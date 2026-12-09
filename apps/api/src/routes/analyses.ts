import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { HttpError } from "../errors.js";
import type { Config } from "../config.js";
import type { Db } from "../db/index.js";
import { createAnalysis, getAnalysis } from "../db/repository.js";
import type { LlmProvider } from "../llm/index.js";
import { runAnalysis } from "../pipeline/analyse.js";
import { ingestFiles } from "../pipeline/ingest.js";
import { buildAnalysisResponse } from "../services/analyses.js";

const INSTRUCTION_MIN = 3;
const INSTRUCTION_MAX = 2000;

export function parseInstruction(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new HttpError(400, "INSTRUCTION_REQUIRED", "Provide an analysis instruction in the 'instruction' field.");
  }
  const instruction = raw.trim();
  if (instruction.length < INSTRUCTION_MIN || instruction.length > INSTRUCTION_MAX) {
    throw new HttpError(
      400,
      "INSTRUCTION_LENGTH",
      `Instruction must be between ${INSTRUCTION_MIN} and ${INSTRUCTION_MAX} characters.`,
    );
  }
  return instruction;
}

export function createAnalysesRouter(deps: { db: Db; config: Config; provider: LlmProvider }): Router {
  const { db, config, provider } = deps;
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      files: config.maxFiles,
      fileSize: config.maxFileBytes,
      fields: 5,
      fieldSize: 8 * 1024,
    },
  }).array("files", config.maxFiles);

  // Translate multer's errors into our JSON error envelope.
  const uploadMiddleware = (req: Request, res: Response, next: NextFunction) => {
    upload(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        switch (err.code) {
          case "LIMIT_FILE_SIZE":
            return next(
              new HttpError(
                413,
                "FILE_TOO_LARGE",
                `A file exceeds the ${Math.round(config.maxFileBytes / (1024 * 1024))} MB limit. Upload was not processed.`,
              ),
            );
          case "LIMIT_FILE_COUNT":
            return next(new HttpError(400, "TOO_MANY_FILES", `You can upload at most ${config.maxFiles} files.`));
          case "LIMIT_UNEXPECTED_FILE":
            return next(new HttpError(400, "UNEXPECTED_FIELD", "Files must be sent in the 'files' field."));
          default:
            return next(new HttpError(400, "BAD_UPLOAD", "The upload could not be read."));
        }
      }
      return next(err);
    });
  };

  // POST /api/analyses  (multipart: files[], instruction)
  router.post("/", uploadMiddleware, async (req, res) => {
    const instruction = parseInstruction(req.body?.instruction);
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      throw new HttpError(400, "NO_FILES", "Upload at least one document in the 'files' field.");
    }

    const analysisId = createAnalysis(db, instruction);
    const documents = await ingestFiles(db, analysisId, files, {
      maxFileBytes: config.maxFileBytes,
      maxChunksPerDocument: config.maxChunksPerDocument,
      chunkChars: config.chunkChars,
      chunkOverlapChars: config.chunkOverlapChars,
    });

    await runAnalysis(db, provider, analysisId, instruction);
    res.status(201).json(buildAnalysisResponse(db, analysisId));
  });

  // GET /api/analyses/:id
  router.get("/:id", (req, res) => {
    const id = String(req.params.id);
    if (!getAnalysis(db, id)) {
      throw new HttpError(404, "NOT_FOUND", "Analysis not found.");
    }
    res.json(buildAnalysisResponse(db, id));
  });

  return router;
}

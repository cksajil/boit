import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import type { HealthResponse } from "@boit/shared";
import type { Config } from "./config.js";
import { HttpError } from "./errors.js";
import type { Db } from "./db/index.js";
import { createAnalysesRouter } from "./routes/analyses.js";
import type { LlmProvider } from "./llm/index.js";

export interface AppDeps {
  db: Db;
  config: Config;
  provider: LlmProvider;
}

export function createApp({ db, config, provider }: AppDeps): express.Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: config.webOrigin, methods: ["GET", "POST"] }));
  app.use(express.json({ limit: config.bodyLimitBytes }));

  // Multipart bodies bypass express.json, so cap the whole request size up front.
  const maxRequestBytes = config.maxFiles * config.maxFileBytes + 1024 * 1024;
  app.use("/api/analyses", (req: Request, _res: Response, next: NextFunction) => {
    const length = Number(req.headers["content-length"] ?? 0);
    if (length > maxRequestBytes) {
      next(new HttpError(413, "PAYLOAD_TOO_LARGE", "Upload is too large for the configured limits."));
      return;
    }
    next();
  });

  app.get("/api/health", (_req, res) => {
    let dbStatus: HealthResponse["db"] = "ok";
    try {
      db.prepare("SELECT 1").get();
    } catch {
      dbStatus = "error";
    }
    const body: HealthResponse = { status: "ok", db: dbStatus };
    res.json(body);
  });

  app.use("/api/analyses", createAnalysesRouter({ db, config, provider }));

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found." } });
  });

  // Central error handler. Must keep the 4-arg signature for Express to treat it as one.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
      return;
    }
    const type = (err as { type?: string } | null)?.type;
    if (type === "entity.too.large") {
      res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large." } });
      return;
    }
    if (type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "BAD_JSON", message: "Request body is not valid JSON." } });
      return;
    }
    console.error("Unhandled error:", err);
    res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong. Please try again." } });
  });

  return app;
}

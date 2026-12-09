import { createHash, randomUUID } from "node:crypto";
import type { DocumentSummary } from "@boit/shared";
import type { Db } from "../db/index.js";
import { insertDocument, saveFinding } from "../db/repository.js";
import { chunkPages } from "./chunk.js";
import { ExtractionError, getExtractor } from "./extract/index.js";
import { sanitizeFilename, validateUpload, type UploadedFileLike } from "./validate.js";

export interface IngestOptions {
  maxFileBytes: number;
  maxChunksPerDocument: number;
  chunkChars: number;
  chunkOverlapChars: number;
}

/**
 * Validate, extract and chunk each uploaded file independently.
 * One bad file never aborts the others: it is stored as "rejected" with a reason.
 */
export async function ingestFiles(
  db: Db,
  analysisId: string,
  files: UploadedFileLike[],
  opts: IngestOptions,
): Promise<DocumentSummary[]> {
  const summaries: DocumentSummary[] = [];

  for (const file of files) {
    const id = randomUUID();
    const originalName = sanitizeFilename(file.originalname);
    const sha256 = createHash("sha256").update(file.buffer).digest("hex");
    const base = {
      id,
      analysis_id: analysisId,
      original_name: originalName,
      size_bytes: file.size,
      sha256,
    };

    const reject = (reason: string, mimeType: string | null) => {
      insertDocument(
        db,
        { ...base, mime_type: mimeType, status: "rejected", error: reason, char_count: null },
        [],
      );
      summaries.push({
        id,
        originalName,
        mimeType,
        sizeBytes: file.size,
        status: "rejected",
        reason,
        charCount: null,
      });
    };

    try {
      const validation = await validateUpload(file, opts.maxFileBytes);
      if (!validation.ok) {
        reject(validation.reason, validation.mimeType);
        continue;
      }

      const { pages } = await getExtractor(validation.format).extract(file.buffer);
      const hasPages = validation.format === "pdf";
      const charCount = pages.reduce((sum, p) => sum + p.text.length, 0);
      const { chunks, total } = chunkPages(
        pages,
        { chunkChars: opts.chunkChars, overlapChars: opts.chunkOverlapChars },
        hasPages,
      );
      const kept = chunks.slice(0, opts.maxChunksPerDocument);
      const skipped = total - kept.length;

      insertDocument(
        db,
        { ...base, mime_type: validation.mimeType, status: "accepted", error: null, char_count: charCount },
        kept,
      );
      if (skipped > 0) {
        saveFinding(db, analysisId, "truncation", { docId: id, chunksSkipped: skipped });
      }
      summaries.push({
        id,
        originalName,
        mimeType: validation.mimeType,
        sizeBytes: file.size,
        status: "accepted",
        reason: skipped > 0 ? `Only the first ${kept.length} of ${total} chunks were analysed.` : null,
        charCount,
      });
    } catch (err) {
      if (err instanceof ExtractionError) {
        reject(err.message, null);
      } else {
        console.error("Unexpected ingest failure for", originalName, err);
        reject("Unexpected error while reading this file.", null);
      }
    }
  }

  return summaries;
}

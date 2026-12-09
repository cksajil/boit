import {
  AnalysisResultSchema,
  type AnalysisResponse,
  type DocumentSummary,
} from "@boit/shared";
import type { Db } from "../db/index.js";
import { getAnalysis, listDocuments, listFindings } from "../db/repository.js";

export function toDocumentSummary(row: ReturnType<typeof listDocuments>[number]): DocumentSummary {
  return {
    id: row.id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    status: row.status,
    reason: row.error,
    charCount: row.char_count,
  };
}

/** Assemble the public GET /api/analyses/:id view from the normalised tables. */
export function buildAnalysisResponse(db: Db, analysisId: string): AnalysisResponse | undefined {
  const analysis = getAnalysis(db, analysisId);
  if (!analysis) return undefined;

  const findings = listFindings(db, analysisId);
  const truncated = findings
    .filter((f) => f.kind === "truncation")
    .map((f) => JSON.parse(f.payload_json) as { docId: string; chunksSkipped: number });

  const resultRow = findings.find((f) => f.kind === "result");
  const result = resultRow ? AnalysisResultSchema.parse(JSON.parse(resultRow.payload_json)) : undefined;

  return {
    analysisId: analysis.id,
    instruction: analysis.instruction,
    status: analysis.status,
    createdAt: analysis.created_at,
    documents: listDocuments(db, analysisId).map(toDocumentSummary),
    truncated,
    ...(result ? { result } : {}),
    error: analysis.error,
  };
}

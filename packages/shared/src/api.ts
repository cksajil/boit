import { z } from "zod";
import { AnalysisResultSchema } from "./analysis.js";

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  db: z.enum(["ok", "error"]),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const DocumentStatusSchema = z.enum(["accepted", "rejected", "processed"]);
export type DocumentStatus = z.infer<typeof DocumentStatusSchema>;

export const DocumentSummarySchema = z.object({
  id: z.string(),
  originalName: z.string(),
  mimeType: z.string().nullable(),
  sizeBytes: z.number().int().nonnegative(),
  status: DocumentStatusSchema,
  reason: z.string().nullable(),
  charCount: z.number().int().nonnegative().nullable(),
});
export type DocumentSummary = z.infer<typeof DocumentSummarySchema>;

export const AnalysisStatusSchema = z.enum(["pending", "running", "completed", "failed"]);
export type AnalysisStatus = z.infer<typeof AnalysisStatusSchema>;

export const AnalysisResponseSchema = z.object({
  analysisId: z.string(),
  instruction: z.string(),
  status: AnalysisStatusSchema,
  createdAt: z.string(),
  documents: z.array(DocumentSummarySchema),
  truncated: z.array(z.object({ docId: z.string(), chunksSkipped: z.number().int().nonnegative() })),
  result: AnalysisResultSchema.optional(),
  error: z.string().nullable(),
});
export type AnalysisResponse = z.infer<typeof AnalysisResponseSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

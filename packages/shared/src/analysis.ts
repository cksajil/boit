import { z } from "zod";

/**
 * Single source of truth for the AI output contract.
 * The API validates every LLM response against these schemas; the web app renders them.
 */

export const BasisSchema = z.enum(["extracted_fact", "ai_interpretation"]);
export type Basis = z.infer<typeof BasisSchema>;

export const SourceSchema = z.object({
  docId: z.string().min(1),
  fileName: z.string().min(1),
  page: z.number().int().positive().optional(),
  quote: z.string().optional(),
  basis: BasisSchema,
});
export type Source = z.infer<typeof SourceSchema>;

export const SeveritySchema = z.enum(["low", "medium", "high"]);
export type Severity = z.infer<typeof SeveritySchema>;

export const AnalysisResultSchema = z.object({
  summary: z.string(),
  comparisonTable: z.object({
    columns: z.array(z.string()),
    rows: z.array(
      z.object({
        field: z.string(),
        values: z.array(
          z.object({
            docId: z.string(),
            value: z.string().nullable(),
          }),
        ),
      }),
    ),
  }),
  discrepancies: z.array(
    z.object({
      field: z.string(),
      description: z.string(),
      severity: SeveritySchema,
      sources: z.array(SourceSchema),
    }),
  ),
  missingInformation: z.array(
    z.object({
      item: z.string(),
      expectedIn: z.string(),
      sources: z.array(SourceSchema),
    }),
  ),
  keyValues: z.array(
    z.object({
      key: z.string(),
      value: z.string(),
      sources: z.array(SourceSchema),
    }),
  ),
});
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

/**
 * Stage A output: facts extracted from ONE document only.
 * `quote` is a short verbatim snippet from that document, used as provenance.
 */
export const ExtractedFactSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
  page: z.number().int().positive().nullable(),
  quote: z.string(),
});
export type ExtractedFact = z.infer<typeof ExtractedFactSchema>;

export const DocumentFactsSchema = z.object({
  docId: z.string().min(1),
  facts: z.array(ExtractedFactSchema),
});
export type DocumentFacts = z.infer<typeof DocumentFactsSchema>;

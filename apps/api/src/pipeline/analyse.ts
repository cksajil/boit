import {
  AnalysisResultSchema,
  DocumentFactsSchema,
  type AnalysisResult,
  type ExtractedFact,
  type Source,
} from "@boit/shared";
import type { Db } from "../db/index.js";
import {
  listChunks,
  listDocuments,
  saveFinding,
  setAnalysisStatus,
  setDocumentStatus,
  type DocumentRow,
} from "../db/repository.js";
import { completeValidated, LlmError, type LlmProvider } from "../llm/index.js";
import { STAGE_A_SYSTEM, STAGE_B_SYSTEM, stageAUser, stageBUser } from "../llm/prompts.js";

/** Expected, user-facing analysis failure. */
export class AnalysisFailure extends Error {}

const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** A quote is only accepted if it really appears in the chunk it came from (provenance guard). */
function quoteIsVerbatim(quote: string, chunkText: string): boolean {
  const q = squash(quote);
  return q.length > 0 && squash(chunkText).includes(q);
}

/**
 * Stage A: facts from ONE document only. Each chunk is sent separately and the facts are merged per document.
 * Facts whose quote is not verbatim in the source chunk are dropped.
 */
export async function extractDocumentFacts(
  db: Db,
  provider: LlmProvider,
  doc: DocumentRow,
): Promise<{ facts: ExtractedFact[]; droppedQuotes: number }> {
  const merged = new Map<string, ExtractedFact>();
  let droppedQuotes = 0;

  for (const chunk of listChunks(db, doc.id)) {
    const out = await completeValidated(
      provider,
      STAGE_A_SYSTEM,
      stageAUser(doc.id, doc.original_name, chunk.page, chunk.text),
      DocumentFactsSchema,
    );
    for (const f of out.facts) {
      if (!quoteIsVerbatim(f.quote, chunk.text)) {
        droppedQuotes++;
        continue;
      }
      // Page provenance comes from the chunk we actually read, not from the model.
      const fact: ExtractedFact = { ...f, page: chunk.page };
      const dedupeKey = `${fact.key}\u0000${squash(fact.value)}`;
      if (!merged.has(dedupeKey)) merged.set(dedupeKey, fact);
    }
  }
  return { facts: [...merged.values()], droppedQuotes };
}

/** Walk every Source in the result: docIds must exist, and fileName is forced from our records. */
function enforceSources(result: AnalysisResult, names: Map<string, string>): string | null {
  const bad: string[] = [];
  const visit = (sources: Source[]) => {
    for (const s of sources) {
      const name = names.get(s.docId);
      if (!name) bad.push(s.docId);
      else s.fileName = name;
    }
  };
  result.discrepancies.forEach((d) => visit(d.sources));
  result.missingInformation.forEach((m) => visit(m.sources));
  result.keyValues.forEach((k) => visit(k.sources));
  if (bad.length > 0) {
    return `sources reference unknown docId(s): ${[...new Set(bad)].join(", ")}. Use only the docIds provided.`;
  }
  return null;
}

/**
 * Full two-stage run for one analysis. Persists findings and status; never throws to the caller.
 */
export async function runAnalysis(db: Db, provider: LlmProvider, analysisId: string, instruction: string): Promise<void> {
  setAnalysisStatus(db, analysisId, "running");
  try {
    const docs = listDocuments(db, analysisId).filter((d) => d.status === "accepted");
    if (docs.length === 0) {
      throw new AnalysisFailure("None of the uploaded documents were accepted, so there is nothing to analyse.");
    }

    // Stage A: per document, independent.
    const perDoc: { docId: string; fileName: string; facts: ExtractedFact[] }[] = [];
    for (const doc of docs) {
      const { facts, droppedQuotes } = await extractDocumentFacts(db, provider, doc);
      if (droppedQuotes > 0) {
        console.warn(`[analysis ${analysisId}] dropped ${droppedQuotes} fact(s) with non-verbatim quotes from ${doc.id}`);
      }
      setDocumentStatus(db, doc.id, "processed");
      perDoc.push({ docId: doc.id, fileName: doc.original_name, facts });
    }

    // Stage B: only fact lists, labelled by docId and fileName, plus the instruction.
    const names = new Map(perDoc.map((d) => [d.docId, d.fileName]));
    const result = await completeValidated(
      provider,
      STAGE_B_SYSTEM,
      stageBUser(instruction, perDoc),
      AnalysisResultSchema,
      (value) => enforceSources(value, names),
    );

    saveFinding(db, analysisId, "result", result);
    setAnalysisStatus(db, analysisId, "completed");
  } catch (err) {
    const message =
      err instanceof AnalysisFailure || err instanceof LlmError
        ? err.message
        : "The analysis failed unexpectedly. Please try again.";
    if (!(err instanceof AnalysisFailure || err instanceof LlmError)) {
      console.error(`[analysis ${analysisId}] failed:`, err);
    }
    setAnalysisStatus(db, analysisId, "failed", message);
  }
}

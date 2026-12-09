import { AnalysisResultSchema, DocumentFactsSchema, type AnalysisResult, type ExtractedFact } from "@boit/shared";
import type { z } from "zod";
import { LlmError, type LlmProvider } from "./provider.js";

/**
 * Deterministic offline provider. Stage A uses regex extraction over one chunk;
 * Stage B compares the fact lists it is given. Used when no API key is configured and in tests.
 */

interface Pattern {
  key: string;
  re: RegExp;
}

const PATTERNS: Pattern[] = [
  {
    key: "applicant_name",
    re: /(?:applicant(?:'s)?\s+name|applicant|licensee(?:\s+name)?|proprietor|^\s*name)[ \t]*[:\-][ \t]*([A-Za-z][A-Za-z .'-]{1,80})/im,
  },
  { key: "address", re: /(?:registered\s+|business\s+|residential\s+)?address[ \t]*[:\-][ \t]*([^\n]{5,200})/i },
  {
    key: "licence_number",
    re: /licen[cs]e[ \t]*(?:no\.?|number|#)[ \t]*[:\-]?[ \t]*([A-Z0-9][A-Z0-9/-]{4,})/i,
  },
  {
    key: "expiry_date",
    re: /(?:expiry(?:[ \t]+date)?|expires?(?:[ \t]+on)?|valid[ \t]+(?:until|till|upto))[ \t]*[:\-]?[ \t]*(\d{1,2}[/.-]\d{1,2}[/.-]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}[ \t]+[A-Za-z]{3,9}[ \t]+\d{4})/i,
  },
  {
    key: "annual_revenue",
    re: /(?:annual[ \t]+)?(?:revenue|turnover)[^\n\d]{0,40}?((?:₹|Rs\.?|INR)?[ \t]*\d[\d,]*(?:\.\d+)?)/i,
  },
];

const LABELS: Record<string, string> = {
  applicant_name: "Applicant name",
  address: "Address",
  licence_number: "Licence number",
  expiry_date: "Licence expiry date",
  annual_revenue: "Annual revenue",
};

const SEVERITY: Record<string, "low" | "medium" | "high"> = {
  applicant_name: "low",
  address: "medium",
  licence_number: "high",
  expiry_date: "medium",
  annual_revenue: "high",
};

/** Strip XML-ish tags and whitespace differences so quotes can be checked against chunk text. */
export function normalizeForMatch(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeValue(key: string, value: string): string {
  switch (key) {
    case "applicant_name":
      return value.toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
    case "address":
      return value.toLowerCase().replace(/[^a-z0-9]/g, "");
    case "licence_number":
      return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    case "annual_revenue":
      return value.replace(/[^0-9.]/g, "");
    case "expiry_date": {
      const digits = value.replace(/\D/g, "");
      return digits;
    }
    default:
      return value.trim().toLowerCase();
  }
}

interface DocFacts {
  docId: string;
  fileName: string;
  facts: ExtractedFact[];
}

function parseStageAInput(user: string): { docId: string; fileName: string; page: number | null; text: string } {
  const match = /<document_chunk docId="([^"]*)" fileName="([^"]*)" page="([^"]*)">\n([\s\S]*?)\n<\/document_chunk>/.exec(
    user,
  );
  if (!match) throw new LlmError("Mock provider: stage A input is malformed.");
  const [, docId = "", fileName = "", page = "", text = ""] = match;
  const pageNum = Number.parseInt(page, 10);
  return { docId, fileName, page: Number.isFinite(pageNum) ? pageNum : null, text };
}

function parseStageBInput(user: string): DocFacts[] {
  const re = /<document_facts docId="([^"]*)" fileName="([^"]*)">\n([\s\S]*?)\n<\/document_facts>/g;
  const docs: DocFacts[] = [];
  for (const m of user.matchAll(re)) {
    const [, docId = "", fileName = "", json = "[]"] = m;
    docs.push({ docId, fileName, facts: JSON.parse(json) as ExtractedFact[] });
  }
  return docs;
}

function extractFactsFromChunk(text: string, page: number | null): ExtractedFact[] {
  const facts: ExtractedFact[] = [];
  for (const { key, re } of PATTERNS) {
    const match = re.exec(text);
    if (!match) continue;
    const value = (match[1] ?? "").trim();
    if (!value) continue;
    // Quote = the full line containing the match, verbatim from the chunk.
    const lineStart = text.lastIndexOf("\n", match.index) + 1;
    const lineEndIdx = text.indexOf("\n", match.index);
    const line = text.slice(lineStart, lineEndIdx === -1 ? undefined : lineEndIdx).trim();
    facts.push({ key, value, page, quote: line.slice(0, 200) });
  }
  return facts;
}

function stageA(user: string): unknown {
  const chunk = parseStageAInput(user);
  return {
    docId: chunk.docId,
    facts: extractFactsFromChunk(chunk.text, chunk.page),
  };
}

function stageB(user: string): AnalysisResult {
  const docs = parseStageBInput(user);
  const fieldsByDoc = new Map<string, Map<string, ExtractedFact>>();
  for (const d of docs) {
    const byKey = new Map<string, ExtractedFact>();
    for (const f of d.facts) if (!byKey.has(f.key)) byKey.set(f.key, f);
    fieldsByDoc.set(d.docId, byKey);
  }
  const keys = [...new Set(docs.flatMap((d) => d.facts.map((f) => f.key)))].filter((k) => k in LABELS);
  const sourceOf = (d: DocFacts, f: ExtractedFact) => ({
    docId: d.docId,
    fileName: d.fileName,
    ...(f.page !== null ? { page: f.page } : {}),
    quote: f.quote,
    basis: "extracted_fact" as const,
  });

  const comparisonTable = {
    columns: ["Field", ...docs.map((d) => d.fileName)],
    rows: keys.map((key) => ({
      field: LABELS[key] ?? key,
      values: docs.map((d) => ({ docId: d.docId, value: fieldsByDoc.get(d.docId)?.get(key)?.value ?? null })),
    })),
  };

  const discrepancies: AnalysisResult["discrepancies"] = [];
  const keyValues: AnalysisResult["keyValues"] = [];
  for (const key of keys) {
    const present = docs
      .map((d) => ({ d, f: fieldsByDoc.get(d.docId)?.get(key) }))
      .filter((x): x is { d: DocFacts; f: ExtractedFact } => x.f !== undefined);

    for (const { d, f } of present) {
      keyValues.push({ key: LABELS[key] ?? key, value: f.value, sources: [sourceOf(d, f)] });
    }

    const distinct = new Set(present.map((x) => normalizeValue(key, x.f.value)));
    if (present.length >= 2 && distinct.size > 1) {
      const values = present.map((x) => `"${x.f.value}" (${x.d.fileName})`).join(" vs ");
      const description =
        key === "annual_revenue"
          ? `Declared annual revenue differs across documents: ${values}.`
          : `${LABELS[key]} differs across documents: ${values}.`;
      discrepancies.push({
        field: LABELS[key] ?? key,
        description,
        severity: SEVERITY[key] ?? "medium",
        sources: present.map((x) => sourceOf(x.d, x.f)),
      });
    }
  }

  // Missing information: fields present in other documents but absent from the first (primary) document.
  const missingInformation: AnalysisResult["missingInformation"] = [];
  const primary = docs[0];
  if (primary) {
    const primaryKeys = fieldsByDoc.get(primary.docId) ?? new Map();
    for (const key of keys) {
      if (primaryKeys.has(key)) continue;
      const elsewhere = docs.filter((d) => d.docId !== primary.docId && fieldsByDoc.get(d.docId)?.has(key));
      if (elsewhere.length === 0) continue;
      missingInformation.push({
        item: LABELS[key] ?? key,
        expectedIn: primary.fileName,
        sources: [
          {
            docId: primary.docId,
            fileName: primary.fileName,
            basis: "ai_interpretation",
          },
          ...elsewhere.map((d) => ({
            docId: d.docId,
            fileName: d.fileName,
            basis: "extracted_fact" as const,
            quote: fieldsByDoc.get(d.docId)?.get(key)?.quote,
            ...(fieldsByDoc.get(d.docId)?.get(key)?.page != null
              ? { page: fieldsByDoc.get(d.docId)?.get(key)?.page as number }
              : {}),
          })),
        ],
      });
    }
  }

  const high = discrepancies.filter((d) => d.severity === "high").length;
  const summary =
    `Compared ${docs.length} document(s) across ${keys.length} field(s). ` +
    `Found ${discrepancies.length} discrepanc${discrepancies.length === 1 ? "y" : "ies"} (${high} high severity) ` +
    `and ${missingInformation.length} missing item(s). ` +
    `Values are shown as extracted; the mock provider does not interpret beyond direct comparison.`;

  return {
    summary,
    comparisonTable,
    discrepancies,
    missingInformation,
    keyValues,
  };
}

export class MockProvider implements LlmProvider {
  readonly name = "mock";

  async complete(_system: string, user: string, schema: z.ZodType): Promise<unknown> {
    if (schema === DocumentFactsSchema) return stageA(user);
    if (schema === AnalysisResultSchema) return stageB(user);
    throw new LlmError("Mock provider does not support this schema.");
  }
}

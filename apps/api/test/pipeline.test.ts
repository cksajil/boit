import { describe, expect, it } from "vitest";
import { openDb } from "../src/db/index.js";
import { createAnalysis } from "../src/db/repository.js";
import { runAnalysis } from "../src/pipeline/analyse.js";
import { ingestFiles } from "../src/pipeline/ingest.js";
import { MockProvider } from "../src/llm/mock.js";
import { buildAnalysisResponse } from "../src/services/analyses.js";
import { sampleFile, testConfig } from "./helpers.js";

const INSTRUCTION = "Identify inconsistencies between the application form and supporting documents";

async function analyseSamples() {
  const db = openDb(":memory:");
  const analysisId = createAnalysis(db, INSTRUCTION);
  const cfg = testConfig();
  const docs = await ingestFiles(
    db,
    analysisId,
    [
      sampleFile("application_form.txt"),
      sampleFile("trade_licence.pdf"),
      sampleFile("financials.csv"),
      sampleFile("notes.exe"),
    ],
    {
      maxFileBytes: cfg.maxFileBytes,
      maxChunksPerDocument: cfg.maxChunksPerDocument,
      chunkChars: cfg.chunkChars,
      chunkOverlapChars: cfg.chunkOverlapChars,
    },
  );
  await runAnalysis(db, new MockProvider(), analysisId, INSTRUCTION);
  const response = buildAnalysisResponse(db, analysisId);
  if (!response) throw new Error("analysis missing");
  const docId = (name: string) => {
    const d = docs.find((x) => x.originalName === name);
    if (!d) throw new Error(`no document ${name}`);
    return d.id;
  };
  return { response, docId, docs };
}

describe("pipeline with MockProvider on the synthetic samples", () => {
  it("reports name, address, licence number and revenue discrepancies with the correct source docIds", async () => {
    const { response, docId } = await analyseSamples();
    expect(response.status).toBe("completed");
    const result = response.result;
    expect(result).toBeDefined();
    if (!result) return;

    const form = docId("application_form.txt");
    const licence = docId("trade_licence.pdf");
    const csv = docId("financials.csv");

    const byField = (field: string) => result.discrepancies.find((d) => d.field === field);

    const name = byField("Applicant name");
    expect(name, "name discrepancy").toBeDefined();
    expect(name?.sources.map((s) => s.docId).sort()).toEqual([form, licence].sort());

    const address = byField("Address");
    expect(address, "address discrepancy").toBeDefined();
    expect(address?.sources.map((s) => s.docId).sort()).toEqual([form, licence].sort());

    const licenceNo = byField("Licence number");
    expect(licenceNo, "licence number discrepancy").toBeDefined();
    expect(licenceNo?.severity).toBe("high");
    expect(licenceNo?.sources.map((s) => s.docId).sort()).toEqual([form, licence].sort());

    const revenue = byField("Annual revenue");
    expect(revenue, "revenue discrepancy").toBeDefined();
    expect(revenue?.sources.map((s) => s.docId).sort()).toEqual([form, csv].sort());
    expect(revenue?.description).toContain("48,00,000");
    expect(revenue?.description).toContain("4150000");
  });

  it("gives every discrepancy extracted-fact sources with verbatim quotes and page numbers for PDFs", async () => {
    const { response, docId } = await analyseSamples();
    const licence = docId("trade_licence.pdf");
    for (const d of response.result?.discrepancies ?? []) {
      expect(d.sources.length).toBeGreaterThanOrEqual(2);
      for (const s of d.sources) {
        expect(s.basis).toBe("extracted_fact");
        expect(s.quote && s.quote.length > 0).toBe(true);
      }
    }
    const pdfSource = response.result?.discrepancies
      .flatMap((d) => d.sources)
      .find((s) => s.docId === licence);
    expect(pdfSource?.page).toBe(1);
  });

  it("never attributes findings to the rejected file and reports the expiry date missing from the form", async () => {
    const { response, docId } = await analyseSamples();
    const rejected = docId("notes.exe");
    const all = [
      ...(response.result?.discrepancies ?? []).flatMap((d) => d.sources),
      ...(response.result?.missingInformation ?? []).flatMap((m) => m.sources),
      ...(response.result?.keyValues ?? []).flatMap((k) => k.sources),
    ];
    expect(all.some((s) => s.docId === rejected)).toBe(false);

    const missing = response.result?.missingInformation.find((m) => m.item === "Licence expiry date");
    expect(missing?.expectedIn).toBe("application_form.txt");
    expect(response.documents.find((d) => d.originalName === "notes.exe")?.status).toBe("rejected");
  });
});

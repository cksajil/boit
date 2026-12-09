import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db/index.js";
import { MockProvider } from "../src/llm/mock.js";
import { sampleFile, testConfig } from "./helpers.js";

const INSTRUCTION = "Identify inconsistencies between the application form and supporting documents";

function makeApp(overrides: Parameters<typeof testConfig>[0] = {}) {
  const config = testConfig(overrides);
  const db = openDb(":memory:");
  return createApp({ db, config, provider: new MockProvider() });
}

/** Error bodies must be { error: { code, message } } and never leak a stack trace. */
function expectCleanError(text: string) {
  expect(text).not.toMatch(/\n\s+at /);
  expect(text).not.toContain("node_modules");
}

function pngBytes(): Buffer {
  return Buffer.concat([Buffer.from("89504E470D0A1A0A0000000D49484452", "hex"), Buffer.alloc(64)]);
}

describe("POST /api/analyses", () => {
  it("rejects an executable disguised as a document, but still analyses the valid samples", async () => {
    const app = makeApp();
    const form = sampleFile("application_form.txt");
    const licence = sampleFile("trade_licence.pdf");
    const exe = sampleFile("notes.exe");

    const res = await request(app)
      .post("/api/analyses")
      .field("instruction", INSTRUCTION)
      .attach("files", form.buffer, "application_form.txt")
      .attach("files", licence.buffer, "trade_licence.pdf")
      .attach("files", exe.buffer, "notes.exe");

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("completed");
    const rejected = res.body.documents.find((d: { originalName: string }) => d.originalName === "notes.exe");
    expect(rejected.status).toBe("rejected");
    expect(rejected.reason).toMatch(/Unsupported content type/);
    expect(res.body.result.discrepancies.length).toBeGreaterThan(0);
  });

  it("rejects an oversized file with a clear 413 error and creates no analysis", async () => {
    const app = makeApp({ maxFileBytes: 1024 });
    const big = Buffer.alloc(4096, "a");

    const res = await request(app)
      .post("/api/analyses")
      .field("instruction", INSTRUCTION)
      .attach("files", big, "huge.txt");

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("FILE_TOO_LARGE");
    expect(res.body.error.message).toMatch(/MB limit/);
    expectCleanError(res.text);
  });

  it("marks unsupported and empty files as rejected with a reason, without failing the other documents", async () => {
    const app = makeApp();
    const form = sampleFile("application_form.txt");

    const res = await request(app)
      .post("/api/analyses")
      .field("instruction", INSTRUCTION)
      .attach("files", form.buffer, "application_form.txt")
      .attach("files", pngBytes(), "scan.png")
      .attach("files", Buffer.alloc(0), "empty.pdf")
      .attach("files", Buffer.from("this is text pretending to be a pdf"), "fake.pdf");

    expect(res.status).toBe(201);
    const byName = Object.fromEntries(
      res.body.documents.map((d: { originalName: string; status: string; reason: string | null }) => [d.originalName, d]),
    ) as Record<string, { status: string; reason: string | null }>;
    expect(byName["application_form.txt"]?.status).toBe("processed");
    expect(byName["scan.png"]?.status).toBe("rejected");
    expect(byName["scan.png"]?.reason).toMatch(/Unsupported content type "image\/png"/);
    expect(byName["empty.pdf"]?.reason).toBe("File is empty.");
    expect(byName["fake.pdf"]?.reason).toMatch(/not a valid PDF/);
    expect(res.body.status).toBe("completed");
  });

  it("fails clearly when no uploaded document is usable", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/api/analyses")
      .field("instruction", INSTRUCTION)
      .attach("files", sampleFile("notes.exe").buffer, "notes.exe");

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("failed");
    expect(res.body.error).toMatch(/None of the uploaded documents were accepted/);
  });

  it("returns 400 for a missing instruction, a missing file field, and too many files", async () => {
    const app = makeApp({ maxFiles: 2 });
    const form = sampleFile("application_form.txt");

    const noInstruction = await request(app).post("/api/analyses").attach("files", form.buffer, "a.txt");
    expect(noInstruction.status).toBe(400);
    expect(noInstruction.body.error.code).toBe("INSTRUCTION_REQUIRED");

    const noFiles = await request(app).post("/api/analyses").field("instruction", INSTRUCTION);
    expect(noFiles.status).toBe(400);
    expect(noFiles.body.error.code).toBe("NO_FILES");

    const tooMany = await request(app)
      .post("/api/analyses")
      .field("instruction", INSTRUCTION)
      .attach("files", form.buffer, "a.txt")
      .attach("files", form.buffer, "b.txt")
      .attach("files", form.buffer, "c.txt");
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.code).toBe("TOO_MANY_FILES");
    expectCleanError(tooMany.text);
  });

  it("returns 404 for an unknown analysis and 200 for the health check", async () => {
    const app = makeApp();
    const missing = await request(app).get("/api/analyses/does-not-exist");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");

    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: "ok", db: "ok" });
  });
});

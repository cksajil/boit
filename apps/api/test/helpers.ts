import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config as baseConfig } from "../src/config.js";
import type { UploadedFileLike } from "../src/pipeline/validate.js";

/** Repo-root samples/ folder (synthetic data only). */
export const SAMPLES_DIR = fileURLToPath(new URL("../../../samples/", import.meta.url));

export function sampleFile(name: string): UploadedFileLike & { mimetype: string } {
  const buffer = readFileSync(`${SAMPLES_DIR}${name}`);
  return { originalname: name, size: buffer.length, buffer, mimetype: "application/octet-stream" };
}

/** Config for tests: in-memory DB, mock LLM, and an easy-to-exceed size limit. */
export function testConfig(overrides: Partial<typeof baseConfig> = {}) {
  return {
    ...baseConfig,
    dbPath: ":memory:",
    llmProvider: "mock" as const,
    anthropicApiKey: undefined,
    openaiApiKey: undefined,
    ...overrides,
  };
}

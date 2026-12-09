import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// Load the repo-root .env regardless of the working directory (works from src/ and dist/).
const repoRoot = path.resolve(fileURLToPath(new URL("../../../", import.meta.url)));
dotenv.config({ path: path.join(repoRoot, ".env") });

const num = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  port: num(process.env.PORT, 4000),
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  dbPath: path.resolve(repoRoot, process.env.DB_PATH ?? "./data/boit.db"),
  bodyLimitBytes: num(process.env.REQUEST_BODY_LIMIT_KB, 100) * 1024,
  maxFiles: num(process.env.MAX_FILES, 10),
  maxFileBytes: num(process.env.MAX_FILE_MB, 10) * 1024 * 1024,
  maxChunksPerDocument: num(process.env.MAX_CHUNKS_PER_DOCUMENT, 20),
  chunkChars: num(process.env.CHUNK_CHARS, 3000),
  chunkOverlapChars: num(process.env.CHUNK_OVERLAP_CHARS, 300),
  llmProvider: (process.env.LLM_PROVIDER ?? "auto") as "auto" | "mock" | "anthropic" | "openai",
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || undefined,
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-5-5",
  openaiApiKey: process.env.OPENAI_API_KEY || undefined,
  openaiModel: process.env.OPENAI_MODEL ?? "gpt-4.1",
} as const;

export type Config = typeof config;

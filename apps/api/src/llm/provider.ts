import type { z } from "zod";

/**
 * Provider-agnostic LLM interface. `complete` returns parsed JSON (unknown);
 * callers validate it against the zod schema, so providers never need to be trusted.
 */
export interface LlmProvider {
  readonly name: string;
  complete(system: string, user: string, schema: z.ZodType): Promise<unknown>;
}

/** Provider-level failure. Message is safe to show to users (never contains keys or raw payloads). */
export class LlmError extends Error {}

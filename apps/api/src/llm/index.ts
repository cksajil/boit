import type { z } from "zod";
import type { Config } from "../config.js";
import { AnthropicProvider } from "./anthropic.js";
import { MockProvider } from "./mock.js";
import { OpenAIProvider } from "./openai.js";
import { LlmError, type LlmProvider } from "./provider.js";

export type { LlmProvider } from "./provider.js";
export { LlmError } from "./provider.js";

export function createProvider(config: Config): LlmProvider {
  const choice = config.llmProvider;
  if (choice === "anthropic" || (choice === "auto" && config.anthropicApiKey)) {
    if (!config.anthropicApiKey) throw new Error("LLM_PROVIDER=anthropic requires ANTHROPIC_API_KEY.");
    return new AnthropicProvider(config.anthropicApiKey, config.anthropicModel);
  }
  if (choice === "openai" || (choice === "auto" && config.openaiApiKey)) {
    if (!config.openaiApiKey) throw new Error("LLM_PROVIDER=openai requires OPENAI_API_KEY.");
    return new OpenAIProvider(config.openaiApiKey, config.openaiModel);
  }
  return new MockProvider();
}

/**
 * Call the provider and validate its output against the zod contract.
 * On failure, retry exactly once with the validation error appended; then fail with a clear message.
 * `check` runs extra semantic validation (e.g. docIds must exist) after the schema passes.
 */
export async function completeValidated<T>(
  provider: LlmProvider,
  system: string,
  user: string,
  schema: z.ZodType<T>,
  check?: (value: T) => string | null,
): Promise<T> {
  let currentUser = user;
  let lastIssue = "unknown validation failure";

  for (let attempt = 1; attempt <= 2; attempt++) {
    const raw = await provider.complete(system, currentUser, schema);
    const parsed = schema.safeParse(raw);
    if (parsed.success) {
      const issue = check ? check(parsed.data) : null;
      if (!issue) return parsed.data;
      lastIssue = issue;
    } else {
      lastIssue = parsed.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
    }
    currentUser = `${user}\n\n<validation_error>\nYour previous response was rejected: ${lastIssue}\nReturn corrected JSON that matches the schema exactly.\n</validation_error>`;
  }
  throw new LlmError(`The AI returned an invalid response after one retry (${lastIssue}).`);
}

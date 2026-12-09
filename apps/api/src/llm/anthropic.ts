import { zodToJsonSchema } from "zod-to-json-schema";
import type { z } from "zod";
import { LlmError, type LlmProvider } from "./provider.js";

const TOOL_NAME = "submit_result";

export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async complete(system: string, user: string, schema: z.ZodType): Promise<unknown> {
    // Structured output via forced tool use: the tool's input schema is the output contract.
    const inputSchema = zodToJsonSchema(schema, { $refStrategy: "none" }) as Record<string, unknown>;
    delete inputSchema.$schema;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 8000,
        temperature: 0,
        system,
        messages: [{ role: "user", content: user }],
        tools: [
          {
            name: TOOL_NAME,
            description: "Submit the structured result. Call exactly once.",
            input_schema: inputSchema,
          },
        ],
        tool_choice: { type: "tool", name: TOOL_NAME },
      }),
      signal: AbortSignal.timeout(120_000),
    });

    if (!res.ok) {
      throw new LlmError(`Anthropic request failed with status ${res.status}.`);
    }
    const body = (await res.json()) as { content?: { type: string; name?: string; input?: unknown }[] };
    const block = body.content?.find((b) => b.type === "tool_use" && b.name === TOOL_NAME);
    if (!block || block.input === undefined) {
      throw new LlmError("Anthropic returned no structured output.");
    }
    return block.input;
  }
}

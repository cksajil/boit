import { zodToJsonSchema } from "zod-to-json-schema";
import type { z } from "zod";
import { LlmError, type LlmProvider } from "./provider.js";

export class OpenAIProvider implements LlmProvider {
  readonly name = "openai";

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async complete(system: string, user: string, schema: z.ZodType): Promise<unknown> {
    const jsonSchema = zodToJsonSchema(schema, { $refStrategy: "none" });
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0,
        // JSON mode; the schema is spelled out in the system prompt so the model matches it.
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `${system}\n\nRespond with a single JSON object that matches this JSON Schema:\n${JSON.stringify(jsonSchema)}`,
          },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(120_000),
    });

    if (!res.ok) {
      throw new LlmError(`OpenAI request failed with status ${res.status}.`);
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
    const content = body.choices?.[0]?.message?.content;
    if (!content) {
      throw new LlmError("OpenAI returned no structured output.");
    }
    try {
      return JSON.parse(content) as unknown;
    } catch {
      throw new LlmError("OpenAI returned malformed JSON.");
    }
  }
}

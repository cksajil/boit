import { AnalysisResponseSchema, type AnalysisResponse } from "@boit/shared";

export const ACCEPTED_TYPES = ".pdf,.txt,.md,.markdown,.csv";

/** Upload files + instruction. Server validation is authoritative; errors come back as { error: { code, message } }. */
export async function submitAnalysis(files: File[], instruction: string): Promise<AnalysisResponse> {
  const form = new FormData();
  for (const f of files) form.append("files", f, f.name);
  form.append("instruction", instruction.trim());

  let res: Response;
  try {
    res = await fetch("/api/analyses", { method: "POST", body: form });
  } catch {
    throw new Error("Could not reach the server. Is the API running?");
  }

  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === "object" && "error" in body
        ? String((body as { error?: { message?: unknown } }).error?.message ?? "Request failed.")
        : `Request failed (${res.status}).`;
    throw new Error(message);
  }
  return AnalysisResponseSchema.parse(body);
}

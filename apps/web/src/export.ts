import type { AnalysisResponse, Source } from "@boit/shared";

const cite = (s: Source) => `${s.fileName}${s.page ? `, p.${s.page}` : ""}`;
const basisLabel = (s: Source) => (s.basis === "extracted_fact" ? "Extracted fact" : "AI interpretation");

export function toMarkdown(a: AnalysisResponse): string {
  const r = a.result;
  if (!r) return `# Analysis\n\nStatus: ${a.status}${a.error ? `\n\nError: ${a.error}` : ""}\n`;

  const lines: string[] = [];
  lines.push("# Document analysis", "", `**Instruction:** ${a.instruction}`, "");
  lines.push("## Summary", "", r.summary, "");

  lines.push("## Comparison table", "");
  if (r.comparisonTable.rows.length > 0) {
    lines.push(`| ${r.comparisonTable.columns.join(" | ")} |`);
    lines.push(`| ${r.comparisonTable.columns.map(() => "---").join(" | ")} |`);
    for (const row of r.comparisonTable.rows) {
      const vals = row.values.map((v) => (v.value ?? "—").replace(/\|/g, "\\|"));
      lines.push(`| ${[row.field, ...vals].join(" | ")} |`);
    }
  } else {
    lines.push("_No comparable fields found._");
  }
  lines.push("");

  lines.push("## Discrepancies", "");
  if (r.discrepancies.length === 0) lines.push("_None found._");
  for (const d of r.discrepancies) {
    lines.push(`- **${d.field}** (${d.severity}): ${d.description}`);
    lines.push(`  - Sources: ${d.sources.map((s) => `${cite(s)} [${basisLabel(s)}]`).join("; ")}`);
  }
  lines.push("");

  lines.push("## Missing information", "");
  if (r.missingInformation.length === 0) lines.push("_Nothing missing detected._");
  for (const m of r.missingInformation) {
    lines.push(`- **${m.item}** expected in ${m.expectedIn}`);
    lines.push(`  - Sources: ${m.sources.map((s) => `${cite(s)} [${basisLabel(s)}]`).join("; ")}`);
  }
  lines.push("");

  lines.push("## Key values", "");
  if (r.keyValues.length === 0) lines.push("_No key values extracted._");
  for (const k of r.keyValues) {
    lines.push(`- **${k.key}:** ${k.value}  `);
    lines.push(`  Sources: ${k.sources.map((s) => `${cite(s)} [${basisLabel(s)}]`).join("; ")}`);
  }
  lines.push("");

  if (a.truncated.length > 0) {
    lines.push("## Truncation", "", ...a.truncated.map((t) => `- ${t.chunksSkipped} chunk(s) skipped for document ${t.docId}`), "");
  }
  return lines.join("\n");
}

export function toJson(a: AnalysisResponse): string {
  return JSON.stringify(a.result ?? { status: a.status, error: a.error }, null, 2);
}

import Papa from "papaparse";
import { ExtractionError, type Extractor } from "./types.js";

/**
 * Turns CSV into readable, row-per-line text so the LLM sees field names next to values:
 *   Row 2: Field: Annual revenue | Value: 4150000
 * Uses the first row as headers when it is not blank.
 */
export const csvExtractor: Extractor = {
  supports: (mime) => mime === "text/csv",
  async extract(buf) {
    const raw = buf.toString("utf8");
    const parsed = Papa.parse<string[]>(raw, { skipEmptyLines: "greedy" });
    const rows = parsed.data.filter((r) => Array.isArray(r) && r.some((c) => c.trim() !== ""));
    if (rows.length === 0) {
      throw new ExtractionError("CSV contains no data rows.");
    }
    const [headerRow, ...dataRows] = rows;
    const headers = (headerRow ?? []).map((h, i) => h.trim() || `column_${i + 1}`);

    const lines: string[] = [`Headers: ${headers.join(" | ")}`];
    dataRows.forEach((row, i) => {
      const cells = headers.map((h, idx) => `${h}: ${(row[idx] ?? "").trim()}`);
      lines.push(`Row ${i + 1}: ${cells.join(" | ")}`);
    });
    if (dataRows.length === 0) {
      lines.push("(no data rows below the header)");
    }
    return { pages: [{ page: 1, text: lines.join("\n") }] };
  },
};

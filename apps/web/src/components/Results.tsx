import { useState } from "react";
import type { AnalysisResponse } from "@boit/shared";
import { BasisBadge, SourceChips } from "./Badge.js";
import { toJson, toMarkdown } from "../export.js";

type Tab = "summary" | "table" | "discrepancies" | "missing" | "keyvalues";

const TABS: { key: Tab; label: string }[] = [
  { key: "summary", label: "Summary" },
  { key: "table", label: "Comparison table" },
  { key: "discrepancies", label: "Discrepancies" },
  { key: "missing", label: "Missing info" },
  { key: "keyvalues", label: "Key values" },
];

async function copyText(text: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(text);
    return "Copied";
  } catch {
    return "Copy failed. Select the text manually.";
  }
}

export function Results({ analysis }: { analysis: AnalysisResponse }) {
  const [tab, setTab] = useState<Tab>("summary");
  const [notice, setNotice] = useState<string | null>(null);
  const r = analysis.result;

  const doCopy = async (text: string) => setNotice(await copyText(text));

  return (
    <section className="results" aria-label="Analysis results">
      <div className="results-head">
        <div>
          <h2>Results</h2>
          <p className="muted">Instruction: {analysis.instruction}</p>
        </div>
        <div className="actions">
          <button type="button" onClick={() => doCopy(toMarkdown(analysis))} disabled={!r}>
            Copy as Markdown
          </button>
          <button type="button" onClick={() => doCopy(toJson(analysis))} disabled={!r}>
            Copy JSON
          </button>
        </div>
      </div>
      {notice && <p className="muted" role="status">{notice}</p>}

      {analysis.truncated.length > 0 && (
        <p className="warning" role="note">
          Some documents were truncated for analysis:{" "}
          {analysis.truncated.map((t) => `${t.chunksSkipped} chunk(s) skipped`).join(", ")}. Findings may be incomplete.
        </p>
      )}

      {!r ? (
        <p className="error" role="alert">
          {analysis.error ?? "No result available."}
        </p>
      ) : (
        <>
          <nav className="tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.key}
                role="tab"
                aria-selected={tab === t.key}
                className={tab === t.key ? "tab active" : "tab"}
                onClick={() => setTab(t.key)}
              >
                {t.label}
                {t.key === "discrepancies" && ` (${r.discrepancies.length})`}
                {t.key === "missing" && ` (${r.missingInformation.length})`}
              </button>
            ))}
          </nav>

          <div className="panel" role="tabpanel">
            {tab === "summary" && (
              <div className="card">
                <div className="card-head">
                  <BasisBadge sources={[{ docId: "", fileName: "", basis: "ai_interpretation" }]} />
                </div>
                <p>{r.summary}</p>
              </div>
            )}

            {tab === "table" &&
              (r.comparisonTable.rows.length === 0 ? (
                <p className="muted">No comparable fields were found.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        {r.comparisonTable.columns.map((c) => (
                          <th key={c}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {r.comparisonTable.rows.map((row) => (
                        <tr key={row.field}>
                          <th scope="row">{row.field}</th>
                          {row.values.map((v) => (
                            <td key={v.docId}>{v.value ?? <span className="muted">—</span>}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="muted small">Cell values are extracted facts; each column is one uploaded document.</p>
                </div>
              ))}

            {tab === "discrepancies" &&
              (r.discrepancies.length === 0 ? (
                <p className="muted">No discrepancies found.</p>
              ) : (
                r.discrepancies.map((d, i) => (
                  <div className="card" key={`${d.field}-${i}`}>
                    <div className="card-head">
                      <strong>{d.field}</strong>
                      <span className={`sev sev-${d.severity}`}>{d.severity}</span>
                      <BasisBadge sources={d.sources} />
                    </div>
                    <p>{d.description}</p>
                    <SourceChips sources={d.sources} />
                  </div>
                ))
              ))}

            {tab === "missing" &&
              (r.missingInformation.length === 0 ? (
                <p className="muted">Nothing obviously missing.</p>
              ) : (
                r.missingInformation.map((m, i) => (
                  <div className="card" key={`${m.item}-${i}`}>
                    <div className="card-head">
                      <strong>{m.item}</strong>
                      <BasisBadge sources={m.sources} />
                    </div>
                    <p>Expected in: {m.expectedIn}</p>
                    <SourceChips sources={m.sources} />
                  </div>
                ))
              ))}

            {tab === "keyvalues" &&
              (r.keyValues.length === 0 ? (
                <p className="muted">No key values extracted.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Key</th>
                        <th>Value</th>
                        <th>Source</th>
                        <th>Basis</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.keyValues.map((k, i) => (
                        <tr key={`${k.key}-${i}`}>
                          <th scope="row">{k.key}</th>
                          <td>{k.value}</td>
                          <td>
                            <SourceChips sources={k.sources} />
                          </td>
                          <td>
                            <BasisBadge sources={k.sources} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
          </div>
        </>
      )}
    </section>
  );
}

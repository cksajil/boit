import { useState } from "react";
import type { AnalysisResponse } from "@boit/shared";
import { submitAnalysis } from "./api.js";
import { Dropzone } from "./components/Dropzone.js";
import { Results } from "./components/Results.js";

const EXAMPLES = [
  "Identify inconsistencies between the application form and supporting documents",
  "List key values (names, addresses, identifiers, dates, amounts) with their sources",
  "Report which information required for a loan application is missing",
];

const MAX_FILES = 10;
const MAX_BYTES = 10 * 1024 * 1024;

export function App() {
  const [files, setFiles] = useState<File[]>([]);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);

  const addFiles = (incoming: File[]) => {
    setError(null);
    setFiles((prev) => {
      const next = [...prev];
      for (const f of incoming) {
        if (next.length >= MAX_FILES) {
          setError(`You can upload at most ${MAX_FILES} files per analysis.`);
          break;
        }
        if (f.size > MAX_BYTES) {
          setError(`"${f.name}" is larger than 10 MB and will be rejected.`);
        }
        next.push(f);
      }
      return next;
    });
  };

  const run = async () => {
    if (files.length === 0) return setError("Add at least one document.");
    if (instruction.trim().length < 3) return setError("Write an instruction (at least 3 characters).");
    setBusy(true);
    setError(null);
    setAnalysis(null);
    try {
      setAnalysis(await submitAnalysis(files, instruction));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="container">
      <header>
        <h1>Multi-Document Intelligence Workbench</h1>
        <p className="muted">
          Upload documents, give an instruction, and get findings with the document and page behind each one.
        </p>
      </header>

      <section className="card">
        <h2>1. Documents</h2>
        <Dropzone
          files={files}
          disabled={busy}
          onAdd={addFiles}
          onRemove={(i) => setFiles((prev) => prev.filter((_, idx) => idx !== i))}
        />
        {analysis && (
          <div className="doc-status">
            <h3>Per-file status</h3>
            <ul>
              {analysis.documents.map((d) => (
                <li key={d.id}>
                  <span className="file-name">{d.originalName}</span>
                  <span className={`status status-${d.status}`}>{d.status === "rejected" ? "rejected" : "accepted"}</span>
                  {d.reason && <span className="muted"> — {d.reason}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card">
        <h2>2. Instruction</h2>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={3}
          maxLength={2000}
          disabled={busy}
          placeholder="What should be analysed?"
          aria-label="Analysis instruction"
        />
        <div className="chips-row">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="example-chip" onClick={() => setInstruction(ex)} disabled={busy}>
              {ex.length > 60 ? `${ex.slice(0, 57)}…` : ex}
            </button>
          ))}
        </div>
        <div className="actions">
          <button type="button" className="primary" onClick={run} disabled={busy}>
            {busy ? "Analysing…" : "Analyse"}
          </button>
          {busy && <span className="muted" role="status">Reading documents and comparing facts. This can take a little while.</span>}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {analysis && <Results analysis={analysis} />}
    </main>
  );
}

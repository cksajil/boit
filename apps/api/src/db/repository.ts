import { randomUUID } from "node:crypto";
import type { AnalysisStatus, DocumentStatus } from "@boit/shared";
import type { Db } from "./index.js";
import type { Chunk } from "../pipeline/chunk.js";

export interface DocumentRow {
  id: string;
  analysis_id: string;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  sha256: string;
  status: DocumentStatus;
  error: string | null;
  char_count: number | null;
}

export interface AnalysisRow {
  id: string;
  instruction: string;
  created_at: string;
  status: AnalysisStatus;
  error: string | null;
}

export function createAnalysis(db: Db, instruction: string): string {
  const id = randomUUID();
  db.prepare("INSERT INTO analyses (id, instruction, status) VALUES (?, ?, 'pending')").run(id, instruction);
  return id;
}

export function getAnalysis(db: Db, id: string): AnalysisRow | undefined {
  return db.prepare("SELECT * FROM analyses WHERE id = ?").get(id) as AnalysisRow | undefined;
}

export function setAnalysisStatus(db: Db, id: string, status: AnalysisStatus, error: string | null = null): void {
  db.prepare("UPDATE analyses SET status = ?, error = ? WHERE id = ?").run(status, error, id);
}

export function insertDocument(
  db: Db,
  doc: Omit<DocumentRow, "analysis_id"> & { analysis_id: string },
  chunks: Chunk[],
): void {
  const insert = db.transaction(() => {
    db.prepare(
      `INSERT INTO documents (id, analysis_id, original_name, mime_type, size_bytes, sha256, status, error, char_count)
       VALUES (@id, @analysis_id, @original_name, @mime_type, @size_bytes, @sha256, @status, @error, @char_count)`,
    ).run(doc);
    const stmt = db.prepare("INSERT INTO chunks (document_id, idx, page, text) VALUES (?, ?, ?, ?)");
    for (const c of chunks) {
      stmt.run(doc.id, c.idx, c.page, c.text);
    }
  });
  insert();
}

export function listDocuments(db: Db, analysisId: string): DocumentRow[] {
  return db
    .prepare("SELECT * FROM documents WHERE analysis_id = ? ORDER BY rowid")
    .all(analysisId) as DocumentRow[];
}

export function listChunks(db: Db, documentId: string): { idx: number; page: number | null; text: string }[] {
  return db
    .prepare("SELECT idx, page, text FROM chunks WHERE document_id = ? ORDER BY idx")
    .all(documentId) as { idx: number; page: number | null; text: string }[];
}

export function saveFinding(db: Db, analysisId: string, kind: string, payload: unknown): void {
  db.prepare("INSERT INTO findings (analysis_id, kind, payload_json) VALUES (?, ?, ?)").run(
    analysisId,
    kind,
    JSON.stringify(payload),
  );
}

export function listFindings(db: Db, analysisId: string): { kind: string; payload_json: string }[] {
  return db
    .prepare("SELECT kind, payload_json FROM findings WHERE analysis_id = ? ORDER BY id")
    .all(analysisId) as { kind: string; payload_json: string }[];
}

export function setDocumentStatus(db: Db, id: string, status: DocumentStatus): void {
  db.prepare("UPDATE documents SET status = ? WHERE id = ?").run(status, id);
}

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

export type Db = Database.Database;

// schema.sql lives in src/ (not copied by tsc), so resolve it from the app root for both src/ and dist/.
const schemaPath = fileURLToPath(new URL("../../src/db/schema.sql", import.meta.url));

export function migrate(db: Db): void {
  db.exec(fs.readFileSync(schemaPath, "utf8"));
}

export function openDb(file: string): Db {
  if (file !== ":memory:") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

import path from "node:path";
import { fileTypeFromBuffer } from "file-type";

export type FileFormat = "pdf" | "text" | "csv";

export type Validation =
  | { ok: true; mimeType: string; format: FileFormat }
  | { ok: false; mimeType: string | null; reason: string };

export interface UploadedFileLike {
  originalname: string;
  size: number;
  buffer: Buffer;
}

const TEXT_TYPES: Record<string, { mime: string; format: FileFormat }> = {
  ".txt": { mime: "text/plain", format: "text" },
  ".md": { mime: "text/markdown", format: "text" },
  ".markdown": { mime: "text/markdown", format: "text" },
  ".csv": { mime: "text/csv", format: "csv" },
};

const ALLOWED_LIST = "PDF, TXT, MD, CSV";

/**
 * Sanitise a user-supplied filename for display and storage.
 * Keeps only the base name, strips control characters and path separators, caps the length.
 */
export function sanitizeFilename(original: string): string {
  const base = path.basename(original.replace(/\\/g, "/"));
  const cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[^A-Za-z0-9._()\-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120)
    .trim();
  return cleaned.length > 0 ? cleaned : "unnamed";
}

/** True when the buffer is valid UTF-8 and contains no NUL bytes in its first 8 KB. */
export function looksLikeText(buf: Buffer): boolean {
  const head = buf.subarray(0, 8192);
  if (head.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate an upload by its content (magic bytes), not just its extension.
 * Returns a user-facing reason when rejected; never throws for bad input.
 */
export async function validateUpload(file: UploadedFileLike, maxBytes: number): Promise<Validation> {
  const ext = path.extname(file.originalname).toLowerCase();
  const reject = (reason: string, mimeType: string | null = null): Validation => ({ ok: false, mimeType, reason });

  if (file.size === 0 || file.buffer.length === 0) {
    return reject("File is empty.");
  }
  if (file.size > maxBytes) {
    return reject(`File is larger than the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
  }

  const detected = await fileTypeFromBuffer(file.buffer);
  if (detected) {
    if (detected.mime !== "application/pdf") {
      return reject(`Unsupported content type "${detected.mime}". Allowed: ${ALLOWED_LIST}.`, detected.mime);
    }
    if (ext !== ".pdf") {
      return reject(`File contains a PDF but has the extension "${ext || "none"}".`, detected.mime);
    }
    return { ok: true, mimeType: "application/pdf", format: "pdf" };
  }

  if (ext === ".pdf") {
    return reject("File has a .pdf extension but its contents are not a valid PDF.");
  }

  const textType = TEXT_TYPES[ext];
  if (!textType) {
    return reject(`Unsupported file type "${ext || "no extension"}". Allowed: ${ALLOWED_LIST}.`);
  }
  if (!looksLikeText(file.buffer)) {
    return reject("File is not readable as UTF-8 text (it may be binary).", textType.mime);
  }
  return { ok: true, mimeType: textType.mime, format: textType.format };
}

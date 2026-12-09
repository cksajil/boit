import type { PageText } from "./extract/index.js";

export interface Chunk {
  idx: number;
  page: number | null;
  text: string;
}

export interface ChunkOptions {
  chunkChars: number;
  overlapChars: number;
}

export interface ChunkResult {
  chunks: Chunk[];
  total: number;
}

/**
 * Chunk page by page: each page is split into windows of ~chunkChars with overlapChars carried
 * into the next window, so facts that straddle a boundary are still seen whole in one chunk.
 * `page` is null for documents without pages (text, CSV).
 */
export function chunkPages(
  pages: PageText[],
  opts: ChunkOptions,
  hasPages: boolean,
): ChunkResult {
  if (opts.overlapChars >= opts.chunkChars) {
    throw new Error("overlapChars must be smaller than chunkChars");
  }
  const step = opts.chunkChars - opts.overlapChars;
  const chunks: Chunk[] = [];

  for (const { page, text } of pages) {
    if (text.length === 0) continue;
    for (let start = 0; start < text.length; start += step) {
      const slice = text.slice(start, start + opts.chunkChars).trim();
      if (slice.length > 0) {
        chunks.push({ idx: chunks.length, page: hasPages ? page : null, text: slice });
      }
      if (start + opts.chunkChars >= text.length) break;
    }
  }
  return { chunks, total: chunks.length };
}

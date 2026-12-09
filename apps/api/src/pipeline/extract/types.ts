export interface PageText {
  page: number;
  text: string;
}

export interface ExtractionResult {
  pages: PageText[];
}

export interface Extractor {
  supports(mime: string): boolean;
  extract(buf: Buffer): Promise<ExtractionResult>;
}

/** Thrown for documents that are valid files but cannot yield usable text. Message is user-facing. */
export class ExtractionError extends Error {}

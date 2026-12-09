import { ExtractionError, type Extractor } from "./types.js";

const TEXT_MIMES = new Set(["text/plain", "text/markdown"]);

export const textExtractor: Extractor = {
  supports: (mime) => TEXT_MIMES.has(mime),
  async extract(buf) {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    } catch {
      throw new ExtractionError("File is not valid UTF-8 text.");
    }
    text = text.replace(/\r\n?/g, "\n").trim();
    if (text.length === 0) {
      throw new ExtractionError("File contains no readable text.");
    }
    // Plain text has no pages; use a single logical page 1.
    return { pages: [{ page: 1, text }] };
  },
};

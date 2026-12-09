import type { FileFormat } from "../validate.js";
import { csvExtractor } from "./csv.js";
import { pdfExtractor } from "./pdf.js";
import { textExtractor } from "./text.js";
import type { Extractor } from "./types.js";

export type { Extractor, ExtractionResult, PageText } from "./types.js";
export { ExtractionError } from "./types.js";

const extractors: Record<FileFormat, Extractor> = {
  pdf: pdfExtractor,
  text: textExtractor,
  csv: csvExtractor,
};

export function getExtractor(format: FileFormat): Extractor {
  return extractors[format];
}

import pdfParse, { type PdfPageData } from "pdf-parse";
import { ExtractionError, type Extractor, type PageText } from "./types.js";

const PDF_MIME = "application/pdf";

export const pdfExtractor: Extractor = {
  supports: (mime) => mime === PDF_MIME,
  async extract(buf) {
    const pages: PageText[] = [];
    try {
      // pagerender is invoked once per page, in order; collect each page's text separately.
      await pdfParse(buf, {
        pagerender: async (pageData: PdfPageData) => {
          const content = await pageData.getTextContent();
          const text = content.items
            .map((item) => item.str + (item.hasEOL ? "\n" : " "))
            .join("")
            .replace(/[ \t]+/g, " ")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
          pages.push({ page: pages.length + 1, text });
          return text;
        },
      });
    } catch {
      throw new ExtractionError("PDF could not be parsed (it may be corrupt or encrypted).");
    }
    const hasText = pages.some((p) => p.text.length > 0);
    if (!hasText) {
      throw new ExtractionError("PDF has no extractable text (it may be a scanned image; OCR is not supported).");
    }
    return { pages: pages.filter((p) => p.text.length > 0) };
  },
};

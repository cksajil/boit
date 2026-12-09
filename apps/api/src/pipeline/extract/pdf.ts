import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { ExtractionError, type Extractor, type PageText } from "./types.js";

const PDF_MIME = "application/pdf";

export const pdfExtractor: Extractor = {
  supports: (mime) => mime === PDF_MIME,
  async extract(buf) {
    const pages: PageText[] = [];
    let doc: pdfjs.PDFDocumentProxy | undefined;
    try {
      doc = await pdfjs.getDocument({
        data: new Uint8Array(buf),
        isEvalSupported: false,
        disableFontFace: true,
        useSystemFonts: false,
        verbosity: pdfjs.VerbosityLevel.ERRORS,
      }).promise;

      for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
        const page = await doc.getPage(pageNo);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => {
            if (!("str" in item)) return "";
            return item.str + (item.hasEOL ? "\n" : " ");
          })
          .join("")
          .replace(/[ \t]+/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        pages.push({ page: pageNo, text });
        page.cleanup();
      }
    } catch {
      throw new ExtractionError("PDF could not be parsed (it may be corrupt, encrypted or unsupported).");
    } finally {
      await doc?.destroy();
    }

    const withText = pages.filter((p) => p.text.length > 0);
    if (withText.length === 0) {
      throw new ExtractionError("PDF has no extractable text (it may be a scanned image; OCR is not supported).");
    }
    return { pages: withText };
  },
};

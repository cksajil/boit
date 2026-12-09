// Minimal typing for pdf-parse v1 (the package ships no types).
declare module "pdf-parse" {
  export interface PdfPageData {
    getTextContent(): Promise<{ items: { str: string; hasEOL?: boolean }[] }>;
  }
  interface PdfParseOptions {
    pagerender?: (pageData: PdfPageData) => Promise<string> | string;
    max?: number;
  }
  interface PdfParseResult {
    numpages: number;
    text: string;
  }
  function pdfParse(data: Buffer, options?: PdfParseOptions): Promise<PdfParseResult>;
  export default pdfParse;
}

// Generates SYNTHETIC sample documents for a fictional loan application.
// No real people, businesses or identifiers are used.
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import PDFDocument from "pdfkit";

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../samples");
mkdirSync(outDir, { recursive: true });

// 1. Application form (plain text) - the applicant's own statements.
writeFileSync(
  path.join(outDir, "application_form.txt"),
  [
    "LOAN APPLICATION FORM (SYNTHETIC SAMPLE DATA)",
    "",
    "Applicant name: Anita R. Menon",
    "Registered address: 14 Lake View Layout, Koramangala, Bengaluru 560034",
    "Trade licence number: KA-TL-2024-0457812",
    "Declared annual revenue: ₹48,00,000",
    "Loan amount requested: ₹12,00,000",
    "Business type: Home bakery (sole proprietor)",
    "",
  ].join("\n"),
  "utf8",
);

// 2. Trade licence (PDF) - slightly different name, address, licence number, plus expiry date.
await new Promise((resolve, reject) => {
  const doc = new PDFDocument({ size: "A4", margin: 60 });
  const stream = createWriteStream(path.join(outDir, "trade_licence.pdf"));
  stream.on("finish", resolve);
  stream.on("error", reject);
  doc.pipe(stream);
  doc.fontSize(16).text("MUNICIPAL TRADE LICENCE (SYNTHETIC SAMPLE DATA)", { align: "center" });
  doc.moveDown();
  doc.fontSize(12);
  doc.text("Licensee: Anita Menon");
  doc.text("Premises address: 41 Lake View Layout, Koramangala, Bengaluru 560034");
  doc.text("Licence No.: KA-TL-2024-0457821");
  doc.text("Trade category: Food production (home kitchen)");
  doc.text("Valid until: 31-03-2027");
  doc.end();
});

// 3. Financials (CSV) - revenue that disagrees with the form.
writeFileSync(
  path.join(outDir, "financials.csv"),
  [
    "Year,Metric,Amount_INR",
    "2025,Annual revenue,4150000",
    "2025,Total expenses,2900000",
    "2025,Net profit,1250000",
    "",
  ].join("\n"),
  "utf8",
);

// 4. Invalid file: starts with a Windows executable header but is named as a document.
// Should be rejected by magic-byte detection, not by extension alone.
writeFileSync(
  path.join(outDir, "notes.exe"),
  Buffer.concat([Buffer.from("MZ\u0090\u0000\u0003\u0000\u0000\u0000", "latin1"), Buffer.from("\nnot a real program\n")]),
);

console.log(`Sample documents written to ${outDir}`);

import { ConflictException } from "@nestjs/common";
import { extname } from "node:path";
import { officePackage, openDocument } from "./office-package.js";

export type EvidenceUpload = { originalname: string; mimetype: string; size: number; buffer: Buffer };
export const MAX_EVIDENCE_SIZE = 30 * 1024 * 1024;

export function safeOriginalName(value: string) { return value.replace(/[\\/\r\n\u0000-\u001f]/g, "_").slice(0, 240) || "evidencia"; }

export function detectFile(file: EvidenceUpload): { mimeType: string; extension: string } {
  const bytes = file.buffer;
  const ext = extname(file.originalname).toLowerCase();
  const signatures: Array<{ ext: string[]; mime: string; match: () => boolean }> = [
    { ext: [".pdf"], mime: "application/pdf", match: () => bytes.subarray(0, 5).toString() === "%PDF-" },
    { ext: [".jpg", ".jpeg"], mime: "image/jpeg", match: () => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
    { ext: [".png"], mime: "image/png", match: () => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
    { ext: [".gif"], mime: "image/gif", match: () => ["GIF87a", "GIF89a"].includes(bytes.subarray(0, 6).toString()) },
    { ext: [".webp"], mime: "image/webp", match: () => bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP" },
    { ext: [".bmp"], mime: "image/bmp", match: () => bytes.subarray(0, 2).toString() === "BM" },
    { ext: [".tif", ".tiff"], mime: "image/tiff", match: () => ["49492a00", "4d4d002a"].includes(bytes.subarray(0, 4).toString("hex")) },
    { ext: [".avif"], mime: "image/avif", match: () => bytes.subarray(4, 8).toString() === "ftyp" && ["avif", "avis"].includes(bytes.subarray(8, 12).toString()) },
    { ext: [".heic", ".heif"], mime: "image/heic", match: () => bytes.subarray(4, 8).toString() === "ftyp" && ["heic", "heix", "hevc", "mif1", "msf1"].includes(bytes.subarray(8, 12).toString()) },
    { ext: [".ico"], mime: "image/vnd.microsoft.icon", match: () => bytes.subarray(0, 4).toString("hex") === "00000100" },
    { ext: [".svg"], mime: "image/svg+xml", match: () => /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(bytes.subarray(0, 2048).toString("utf8")) },
    { ext: [".docx"], mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", match: () => officePackage(bytes, "word/document.xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document") },
    { ext: [".xlsx"], mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", match: () => officePackage(bytes, "xl/workbook.xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") },
    { ext: [".pptx"], mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", match: () => officePackage(bytes, "ppt/presentation.xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation") },
    { ext: [".odt"], mime: "application/vnd.oasis.opendocument.text", match: () => openDocument(bytes, "application/vnd.oasis.opendocument.text") },
    { ext: [".ods"], mime: "application/vnd.oasis.opendocument.spreadsheet", match: () => openDocument(bytes, "application/vnd.oasis.opendocument.spreadsheet") },
    { ext: [".odp"], mime: "application/vnd.oasis.opendocument.presentation", match: () => openDocument(bytes, "application/vnd.oasis.opendocument.presentation") },
    { ext: [".doc", ".xls", ".ppt"], mime: "application/x-ole-storage", match: () => bytes.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1" },
    { ext: [".txt"], mime: "text/plain", match: () => !bytes.subarray(0, 8192).includes(0) },
    { ext: [".csv"], mime: "text/csv", match: () => !bytes.subarray(0, 8192).includes(0) },
    { ext: [".md"], mime: "text/markdown", match: () => !bytes.subarray(0, 8192).includes(0) },
    { ext: [".xml"], mime: "application/xml", match: () => /^\s*(?:<\?xml|<)/i.test(bytes.subarray(0, 2048).toString("utf8")) && !bytes.subarray(0, 8192).includes(0) },
    { ext: [".json"], mime: "application/json", match: () => /^\s*[\[{]/.test(bytes.subarray(0, 2048).toString("utf8")) && !bytes.subarray(0, 8192).includes(0) },
    { ext: [".rtf"], mime: "application/rtf", match: () => bytes.subarray(0, 5).toString() === "{\\rtf" },
  ];
  const found = signatures.find((entry) => entry.ext.includes(ext) && entry.match());
  if (!found) throw new ConflictException("El formato no coincide con un documento o imagen admitido. Comprueba el archivo e inténtalo de nuevo.");
  return { mimeType: found.mime, extension: ext === ".jpeg" ? ".jpg" : ext };
}

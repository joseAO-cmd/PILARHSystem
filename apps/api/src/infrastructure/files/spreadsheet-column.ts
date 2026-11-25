import { extname, posix } from "node:path";
import { officeXmlReader } from "./office-package.js";

export type SpreadsheetUpload = { originalname: string; buffer: Buffer };
export type SpreadsheetCell = { value: string; numeric?: boolean };
export const MAX_SPREADSHEET_BYTES = 2 * 1024 * 1024;
export const MAX_SPREADSHEET_ROWS = 5000;

export function readSpreadsheetColumn(file: SpreadsheetUpload): SpreadsheetCell[] {
  if (file.buffer.length > MAX_SPREADSHEET_BYTES) throw new Error("El archivo supera los 2 MB.");
  const extension = extname(file.originalname).toLowerCase();
  if (extension === ".xlsx") return readWorkbookColumn(file.buffer);
  if (extension !== ".csv") throw new Error("Usa un archivo XLSX o CSV.");
  return readCsvColumn(file.buffer);
}

function readCsvColumn(bytes: Buffer): SpreadsheetCell[] {
  let content: string;
  try {
    content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    content = new TextDecoder("windows-1252").decode(bytes);
  }
  if (content.includes("\0")) throw new Error("El archivo CSV no es válido.");
  const lines = content.split(/\r\n|\n|\r/);
  if (/^sep=[,;\t]$/i.test(lines[0])) lines.shift();
  while (lines.length && !lines.at(-1)?.trim()) lines.pop();
  if (lines.length > MAX_SPREADSHEET_ROWS + 1) throw new Error("El archivo supera las 5,000 filas de datos.");
  return lines.map((line, index) => {
    const field = /^\s*"((?:[^"]|"")*)"\s*$/.exec(line);
    if (field) return { value: field[1].replaceAll('""', '"').trim() };
    if (/[,;\t"]/.test(line)) throw new Error(`Fila ${index + 1}: usa una sola columna.`);
    return { value: line.trim() };
  });
}

const tag = (name: string) => String.raw`(?:[\w.-]+:)?${name}`;

function attr(element: string, name: string) {
  return new RegExp(String.raw`(?:^|\s)${name}\s*=\s*(["'])(.*?)\1`).exec(element)?.[2];
}

function xmlText(value: string) {
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/g, (entity, key: string) => {
    if (!key.startsWith("#")) return entities[key];
    const code = key.startsWith("#x") ? Number.parseInt(key.slice(2), 16) : Number(key.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

function inlineText(xml: string) {
  const visible = xml.replace(new RegExp(String.raw`<${tag("rPh")}\b[^>]*>[\s\S]*?<\/${tag("rPh")}>`, "g"), "");
  return Array.from(visible.matchAll(new RegExp(String.raw`<${tag("t")}\b[^>]*>([\s\S]*?)<\/${tag("t")}>`, "g")),
    (match) => xmlText(match[1])).join("");
}

function readWorkbookColumn(bytes: Buffer): SpreadsheetCell[] {
  const readPart = officeXmlReader(bytes);
  const workbook = readPart("xl/workbook.xml");
  const relations = readPart("xl/_rels/workbook.xml.rels");
  const sheet = workbook?.match(new RegExp(String.raw`<${tag("sheet")}\b[^>]*>`))?.[0];
  const sheetId = sheet && attr(sheet, String.raw`[\w.-]+:id`);
  const relationships = relations?.match(new RegExp(String.raw`<${tag("Relationship")}\b[^>]*>`, "g")) ?? [];
  const relationship = sheetId && relationships.find((item) => attr(item, "Id") === sheetId && attr(item, "Type")?.endsWith("/worksheet"));
  const target = relationship && attr(relationship, "Target");
  const worksheet = target && readPart(target.startsWith("/") ? target.slice(1) : posix.join("xl", target));
  if (!worksheet) throw new Error("No se pudo leer la primera hoja del archivo XLSX.");

  const shared = readPart("xl/sharedStrings.xml") ?? "";
  const strings = Array.from(shared.matchAll(new RegExp(String.raw`<${tag("si")}\b[^>]*>([\s\S]*?)<\/${tag("si")}>`, "g")),
    (match) => inlineText(match[1]));
  const rows: SpreadsheetCell[] = [];
  let row = 0;
  let column: string | undefined;
  const rowPattern = new RegExp(String.raw`<${tag("row")}\b([^>]*?)(?:\/>|>([\s\S]*?)<\/${tag("row")}>)`, "g");
  const cellPattern = new RegExp(String.raw`<${tag("c")}\b([^>]*?)(?:\/>|>([\s\S]*?)<\/${tag("c")}>)`, "g");
  const valuePattern = new RegExp(String.raw`<${tag("v")}\b[^>]*>([\s\S]*?)<\/${tag("v")}>`);
  const formulaPattern = new RegExp(String.raw`<${tag("f")}\b`);
  for (const [, rowAttributes, contents = ""] of worksheet.matchAll(rowPattern)) {
    row = Number(attr(rowAttributes, "r") ?? row + 1);
    for (const [, attributes, cell = ""] of contents.matchAll(cellPattern)) {
      const type = attr(attributes, "t");
      const raw = valuePattern.exec(cell)?.[1];
      if (type === "e" || type === "b" || type === "d" || formulaPattern.test(cell)) {
        throw new Error(`Fila ${row}: guarda el dato como texto o número, sin fórmulas.`);
      }
      const value = type === "s" ? strings[Number(raw)] : type === "inlineStr" ? inlineText(cell) : xmlText(raw ?? "");
      if (type === "s" && value === undefined) throw new Error("El archivo XLSX contiene una referencia de texto inválida.");
      if (!value?.trim()) continue;
      if (!Number.isInteger(row) || row < 1 || row > MAX_SPREADSHEET_ROWS + 1) throw new Error("Coloca los datos en las primeras 5,001 filas de la hoja.");
      const currentColumn = attr(attributes, "r")?.match(/^[A-Z]+/)?.[0] ?? "A";
      column ??= currentColumn;
      if (currentColumn !== column || rows[row - 1]) throw new Error(`Fila ${row}: usa una sola columna.`);
      rows[row - 1] = { value: value.trim(), numeric: type === undefined || type === "n" };
    }
  }
  return Array.from(rows, (cell) => cell ?? { value: "" });
}

import { BadRequestException } from "@nestjs/common";
import { MAX_SPREADSHEET_ROWS, readSpreadsheetColumn, type SpreadsheetUpload } from "../../../infrastructure/files/spreadsheet-column.js";

type ImportPerson = { firstNames: string; lastNames: string; nationalId: string; row: number };
const headers = {
  names: /^(nombre(s)? completo(s)?|nombre(s)?|nombre(s)? y apellido(s)?)$/,
  documents: /^(dni|d\.n\.i\.?|identidad|documento( nacional)?( de identidad)?|numero de (identidad|dni|documento))$/,
};

function readColumn(file: SpreadsheetUpload, kind: keyof typeof headers, label: string) {
  try {
    const cells = readSpreadsheetColumn(file);
    const heading = cells[0]?.value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase() ?? "";
    const offset = headers[kind].test(heading) ? 1 : 0;
    return { cells: cells.slice(offset), offset };
  } catch (error) {
    throw new BadRequestException(`Archivo de ${label}. ${error instanceof Error ? error.message : "No se pudo leer."}`);
  }
}

export function readGroupPeople(namesFile?: SpreadsheetUpload, documentsFile?: SpreadsheetUpload): ImportPerson[] {
  if (!namesFile || !documentsFile) throw new BadRequestException("Adjunta el archivo de nombres completos y el archivo de DNI.");
  const names = readColumn(namesFile, "names", "nombres");
  const documents = readColumn(documentsFile, "documents", "DNI");
  if (names.cells.length !== documents.cells.length) throw new BadRequestException("Los archivos deben tener el mismo número de filas de datos y estar en el mismo orden.");
  if (names.cells.length > MAX_SPREADSHEET_ROWS) throw new BadRequestException("Importa hasta 5,000 filas de datos por lote.");

  const people: ImportPerson[] = [];
  const seen = new Set<string>();
  for (const [index, name] of names.cells.entries()) {
    const document = documents.cells[index];
    if (!name.value && !document.value) continue;
    const row = index + names.offset + 1;
    const documentRow = index + documents.offset + 1;
    const parts = name.value.split(/\s+/);
    if (parts.length < 2 || parts.length > 5 || parts.some((part) => !/^\p{L}[\p{L}\p{M}.'’\-]*$/u.test(part))) {
      throw new BadRequestException(`Fila ${row} del archivo de nombres: escribe un nombre completo de 2 a 5 palabras.`);
    }
    const split = parts.length > 2 ? parts.length - 2 : 1;
    const firstNames = parts.slice(0, split).join(" ");
    const lastNames = parts.slice(split).join(" ");
    if (firstNames.length > 255 || lastNames.length > 255) throw new BadRequestException(`Fila ${row} del archivo de nombres: el nombre es demasiado largo.`);

    let documentValue = document.value;
    if (document.numeric && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(documentValue)) {
      const number = Number(documentValue);
      if (Number.isSafeInteger(number) && number >= 1e11 && number < 1e13) documentValue = String(number).padStart(13, "0");
    }
    const nationalId = documentValue.replace(/[\s-]/g, "");
    if (!/^\d{13}$/.test(nationalId)) throw new BadRequestException(`Fila ${documentRow} del archivo de DNI: ingresa un DNI de 13 dígitos.`);
    if (seen.has(nationalId)) throw new BadRequestException(`Fila ${documentRow} del archivo de DNI: el documento está repetido en el archivo.`);
    seen.add(nationalId);
    people.push({ firstNames, lastNames, nationalId, row: documentRow });
  }
  if (!people.length) throw new BadRequestException("Los archivos no contienen personas para importar.");
  return people;
}

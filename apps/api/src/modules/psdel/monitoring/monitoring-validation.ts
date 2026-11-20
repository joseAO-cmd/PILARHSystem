import { BadRequestException } from "@nestjs/common";
import { isEmail, isISO8601, isUUID } from "class-validator";
import { departments, forms, type Field, type Kind, type Values } from "./monitoring-definition.js";

export const moneyPattern = /^\d{1,14}(?:\.\d{1,2})?$/;

export const isCalendarDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && isISO8601(value, { strict: true }) && !value.startsWith("0000-");

function validValue(field: Field, value: string | number) {
  const text = String(value);
  switch (field.type) {
    case "integer":
      return /^\d+$/.test(text) && Number.isInteger(Number(text)) && Number(text) >= (field.min ?? 0) && Number(text) <= (field.max ?? 2_147_483_647);
    case "decimal":
      return /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) && Number.isFinite(Number(text));
    case "money":
      return moneyPattern.test(text);
    case "reference":
      return isUUID(text, "4");
    case "date":
      return isCalendarDate(text);
    case "time":
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
    case "department":
      return departments.includes(text);
    case "email":
      return isEmail(text) && text.length <= 254;
    default:
      return typeof value === "string" && text.length <= (field.type === "note" ? 3000 : 200);
  }
}

export function validateRecord(kind: Kind, body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new BadRequestException("El registro no es válido.");
  const input = body as Record<string, unknown>;
  const { fields } = forms[kind];
  const data: Values = {};
  let parentId: string | null = null;
  let amount: string | null = kind === "rse-project" ? "0" : null;
  for (const item of fields) {
    if (item.key === "segment" && data.measurement !== "people") continue;
    const raw = input[item.key];
    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value === "" || value === undefined || value === null) {
      if (item.required) throw new BadRequestException(`${item.label}: campo obligatorio.`);
      continue;
    }
    if ((typeof value !== "string" && typeof value !== "number") || !validValue(item, value)) {
      throw new BadRequestException(`${item.label}: valor no válido.`);
    }
    if (item.type === "reference") parentId = String(value);
    else if (item.type === "money") amount = String(value);
    else data[item.key] = ["integer", "decimal"].includes(item.type) ? Number(value) : value;
  }
  if (data.startDate && data.endDate && data.endDate < data.startDate) {
    throw new BadRequestException("La fecha de finalización debe ser igual o posterior a la fecha de inicio.");
  }
  const hasEmblematic = ["emblematicName", "emblematicLocation", "emblematicActivity"].some((key) => data[key]);
  if ((kind === "gag-emblematic" || hasEmblematic) && !data.emblematicName) {
    throw new BadRequestException("Indica el nombre de la actividad emblemática.");
  }
  return { data, parentId, amount };
}

export function nameFor(kind: Kind, data: Values) {
  if (kind === "gag-emblematic") return String(data.emblematicName ?? "");
  if (kind === "rse-activity") return String(data.description || [data.date, data.lead].join(" · "));
  if (data.firstName && kind !== "rse-project") return [data.firstName, data.lastName].filter(Boolean).join(" ");
  if (kind === "gag-activity") return String(data.name || data.group);
  return String(data.name ?? data.label ?? "");
}

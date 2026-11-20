export const csvCell = (input: unknown) => {
  let value = input === null || input === undefined ? "" : input instanceof Date ? input.toISOString().slice(0, 10) : String(input);
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(value)) value = `'${value}`;
  return `"${value.replaceAll('"', '""')}"`;
};

export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const raw = value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "");
    const guarded = /^[=+@\-\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${guarded.replace(/"/g, '""')}"`;
  };
  return [columns.map(escape).join(","), ...rows.map((row) => columns.map((column) => escape(row[column])).join(","))].join("\r\n");
}

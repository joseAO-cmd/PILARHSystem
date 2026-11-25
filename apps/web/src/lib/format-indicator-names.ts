export function formatIndicatorNames(names: readonly string[] = []) {
  return names
    .map((name) => name.trim())
    .sort((a, b) => a.localeCompare(b, "es-HN"))
    .map((name) => name.split(/\s+/).at(-1))
    .filter(Boolean)
    .join(", ") || "—";
}

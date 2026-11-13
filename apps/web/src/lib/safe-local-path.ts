const LOCAL_ORIGIN = "http://dcm.local";

export function safeLocalPath(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) {
    return fallback;
  }
  try {
    const resolved = new URL(value, LOCAL_ORIGIN);
    if (resolved.origin !== LOCAL_ORIGIN || resolved.pathname === "/login" || resolved.pathname === "/recuperar-contrasena") {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

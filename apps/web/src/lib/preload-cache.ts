type PreloadedRequest = { promise: Promise<unknown>; expiresAt: number };
const preloadedGets = new Map<string, PreloadedRequest>();
const CACHE_LIFETIME_MS = 60_000;

export function clearPreloadedGets() {
  preloadedGets.clear();
}

export function takePreloadedGet(url: string): Promise<unknown> | undefined {
  const entry = preloadedGets.get(url);
  if (!entry) return undefined;
  preloadedGets.delete(url);
  return entry.expiresAt > Date.now() ? entry.promise : undefined;
}

export async function preloadGetPaths(baseUrl: string, paths: string[], onSettled: () => void, timeoutMs = 4_500): Promise<number> {
  let failed = 0;
  await Promise.all(paths.map(async (path) => {
    const url = `${baseUrl}${path}`;
    if (preloadedGets.has(url)) { onSettled(); return; }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    let promise: Promise<unknown>;
    promise = fetch(url, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = response.status === 204 ? undefined : await response.json().catch(() => undefined);
        if (!response.ok) throw new Error("No se pudo precargar el módulo.");
        return payload;
      })
      .catch((error: unknown) => {
        failed += 1;
        if (preloadedGets.get(url)?.promise === promise) preloadedGets.delete(url);
        throw error;
      })
      .finally(() => window.clearTimeout(timeout));
    preloadedGets.set(url, { promise, expiresAt: Date.now() + CACHE_LIFETIME_MS });
    try { await promise; } catch { /* La pantalla informará que algunos módulos cargarán al abrirse. */ }
    finally { onSettled(); }
  }));
  return failed;
}

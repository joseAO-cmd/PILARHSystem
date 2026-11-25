import type { NextConfig } from "next";
import path from "node:path";

const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8101/api";
let apiOrigin = "'self'";
try {
  if (/^https?:\/\//i.test(apiBase)) apiOrigin = new URL(apiBase).origin;
} catch {
  apiOrigin = "'self'";
}
const websiteOrigin = process.env.WEB_ORIGIN ?? "";
let developmentHostname = "localhost";
try {
  developmentHostname = new URL(websiteOrigin || "http://localhost:8100").hostname;
} catch {
  developmentHostname = "localhost";
}
const additionalDevOrigins = process.env.NODE_ENV === "production"
  ? []
  : [...new Set(["localhost", "127.0.0.1", developmentHostname])];
const developmentConnectSources = process.env.NODE_ENV === "production"
  ? ""
  : ` ws://localhost:8100 ws://127.0.0.1:8100 ws://${developmentHostname}:8100`;
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  `connect-src 'self'${apiOrigin === "'self'" ? "" : ` ${apiOrigin}`}${developmentConnectSources}`,
].join("; ");

const lanPilot = process.env.DCM_LAN_PILOT === "1";
const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: additionalDevOrigins,
  poweredByHeader: false,
  reactStrictMode: true,
  ...(lanPilot ? { distDir: "dist/lan-pilot" } : { output: "standalone" }),
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  async rewrites() {
    const internalApi = process.env.INTERNAL_API_URL?.replace(/\/+$/, "");
    return internalApi ? [{ source: "/api/:path*", destination: `${internalApi}/api/:path*` }] : [];
  },
  async headers() {
    const headers = [
      { key: "Content-Security-Policy", value: contentSecurityPolicy },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    if (websiteOrigin.startsWith("https://")) headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
    return [{ source: "/:path*", headers }];
  },
};

export default nextConfig;

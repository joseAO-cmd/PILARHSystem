type SessionCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge?: number;
};

export type CookieResponse = {
  cookie(name: string, value: string, options: SessionCookieOptions): unknown;
  clearCookie(name: string, options: Omit<SessionCookieOptions, "maxAge">): unknown;
};

export function sessionCookieName(): string {
  return process.env.AUTH_COOKIE_SECURE === "false" ? "dcm_session" : "__Host-dcm.sid";
}

export function setSessionCookie(response: CookieResponse, token: string, maxAge: number): void {
  response.cookie(sessionCookieName(), token, {
    httpOnly: true,
    secure: process.env.AUTH_COOKIE_SECURE !== "false",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export function clearSessionCookie(response: CookieResponse): void {
  response.clearCookie(sessionCookieName(), {
    httpOnly: true,
    secure: process.env.AUTH_COOKIE_SECURE !== "false",
    sameSite: "lax",
    path: "/",
  });
}

export function sessionCookieValue(header: string | string[] | undefined): string | null {
  const cookieHeader = Array.isArray(header) ? header[0] : header;
  if (!cookieHeader) return null;
  const prefix = `${sessionCookieName()}=`;
  const cookie = cookieHeader.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix));
  return cookie ? cookie.slice(prefix.length) : null;
}

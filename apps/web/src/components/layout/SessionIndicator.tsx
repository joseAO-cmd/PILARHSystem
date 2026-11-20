"use client";

import { useAuthSession } from "./AuthSessionProvider";

export function SessionIndicator() {
  const { status, user } = useAuthSession();
  const message = status === "authenticated"
    ? user.role === "administrador_general" ? `${user.displayName || user.email} · Administrador General` : `${user.email} · ${user.role === "administrador" ? "Administrador" : "Usuario"} · ${user.area}`
    : status === "checking"
      ? "Validando sesión…"
      : status === "unavailable"
        ? "Servicio de sesión no disponible"
        : "Sesión no iniciada";

  return <span className="session-status" role="status">{message}</span>;
}

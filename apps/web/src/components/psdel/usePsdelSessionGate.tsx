"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Notice } from "@/components/ui/Notice";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";

export function usePsdelSessionGate() {
  const router = useRouter();
  const pathname = usePathname();
  const session = useAuthSession();
  useEffect(() => {
    if (session.status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    if (session.status === "authenticated" && session.user.area !== "PSDEL") router.replace("/");
    if (session.status === "authenticated" && session.user.mustChangePassword) router.replace(`/cambiar-contrasena?next=${encodeURIComponent(pathname)}`);
  }, [pathname, router, session.status, session.user]);
  const gate = session.status !== "authenticated"
    ? <Notice title="Validando acceso" announce>Espera mientras comprobamos tu sesión.</Notice>
    : session.user.area !== "PSDEL"
      ? <Notice tone="error" title="Acceso no disponible">Este módulo requiere una cuenta PSDEL.</Notice>
      : null;
  return { session, gate };
}

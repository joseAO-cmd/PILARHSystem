"use client";

import { canAccessPsdelModule, type PsdelModule } from "@/lib/auth-api";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Notice } from "@/components/ui/Notice";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";

export function usePsdelSessionGate(module?: PsdelModule, analysis = false) {
  const router = useRouter();
  const pathname = usePathname();
  const session = useAuthSession();
  const generalAnalysis = analysis && session.user?.role === "administrador_general";
  useEffect(() => {
    if (session.status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    if (session.status === "authenticated" && session.user.area !== "PSDEL" && !generalAnalysis) router.replace("/");
    if (session.status === "authenticated" && session.user.mustChangePassword) router.replace(`/cambiar-contrasena?next=${encodeURIComponent(pathname)}`);
  }, [generalAnalysis, pathname, router, session.status, session.user]);
  const gate = session.status !== "authenticated"
    ? <Notice title="Validando acceso" announce>Espera mientras comprobamos tu sesión.</Notice>
    : session.user.area !== "PSDEL" && !generalAnalysis
      ? <Notice tone="error" title="Acceso no disponible">Este módulo requiere una cuenta PSDEL.</Notice>
      : module && !canAccessPsdelModule(session.user, module)
        ? <Notice tone="error" title="Acceso restringido">Tu cuenta no tiene acceso a este módulo de PSDEL.</Notice>
        : null;
  return { session, gate, generalAnalysis };
}

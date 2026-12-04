"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";
import { Notice } from "@/components/ui/Notice";
import { psdelHome } from "@/lib/auth-api";

export function useRegistryAccess(adminOnly = false, area: "CADE" | "PSDEL" = "CADE") {
  const router = useRouter();
  const pathname = usePathname();
  const session = useAuthSession();
  const { status, user } = session;

  useEffect(() => {
    if (status === "anonymous") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    if (status === "authenticated" && user?.mustChangePassword) {
      router.replace(`/cambiar-contrasena?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (status === "authenticated" && area === "CADE" && user?.area === "PSDEL") {
      router.replace(psdelHome(user));
      return;
    }
    if (status === "authenticated" && (adminOnly && user?.role !== "administrador" ||
        area === "PSDEL" && (user?.area !== "PSDEL" || user.role === "administrador_general" || user.role === "user" && !user.psdelModule))) {
      router.replace("/acceso-denegado");
    }
  }, [adminOnly, area, pathname, router, status, user]);

  if (status === "authenticated" && (user?.area !== area ||
      area === "PSDEL" && (user.role === "administrador_general" || user.role === "user" && !user.psdelModule))) {
    return { ...session, status: "checking" as const, user: null };
  }
  return session;
}

export function RegistryAccessState({ status }: { status: "checking" | "anonymous" | "unavailable" | "authenticated" }) {
  if (status === "unavailable") return <Notice tone="error" title="Servicio temporalmente no disponible">No se pudo comprobar la sesión. Inténtalo más tarde.</Notice>;
  if (status !== "authenticated") return <Notice title="Validando acceso" announce>Espera mientras comprobamos tu sesión.</Notice>;
  return null;
}

export function RegistryHeader({ eyebrow, title, description, area }: { eyebrow: string; title: string; description: string; area?: string }) {
  return (
    <header className="page-heading">
      <p className="eyebrow">{eyebrow}{area ? ` · ${area}` : ""}</p>
      <h1 className="page-title">{title}</h1>
      <p className="page-description">{description}</p>
    </header>
  );
}

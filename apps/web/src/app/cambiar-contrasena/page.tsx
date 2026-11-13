"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PasswordChangeForm } from "@/components/auth/PasswordChangeForm";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";
import { Notice } from "@/components/ui/Notice";
import { safeLocalPath } from "@/lib/safe-local-path";

function FirstPasswordChangeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, user } = useAuthSession();
  const nextPath = safeLocalPath(searchParams.get("next"));

  useEffect(() => {
    if (status === "anonymous") router.replace("/login?next=/cambiar-contrasena");
  }, [status, router]);

  if (status === "checking") return <Notice title="Validando sesión" announce>Espera mientras comprobamos tu acceso.</Notice>;
  if (status === "unavailable") return <Notice tone="error" title="Servicio temporalmente no disponible" announce>No se pudo comprobar la sesión. Inténtalo más tarde.</Notice>;
  if (status === "anonymous" || !user) return <Notice title="Inicia sesión para continuar">Te enviaremos al acceso institucional.</Notice>;
  if (!user.mustChangePassword) {
    return (
      <section className="panel reserved-state">
        <p className="eyebrow">Seguridad de la cuenta</p>
        <h1 className="page-title">No hay un cambio pendiente</h1>
        <Notice title="Tu cuenta está al día">No necesitas cambiar una contraseña temporal.</Notice>
        <div className="action-row"><Link className="button button-secondary" href="/">Ir al inicio</Link></div>
      </section>
    );
  }
  return <PasswordChangeForm firstAccess returnTo={nextPath} />;
}

export default function FirstPasswordChangePage() {
  return <Suspense fallback={<Notice title="Validando sesión" announce>Espera mientras comprobamos tu acceso.</Notice>}><FirstPasswordChangeContent /></Suspense>;
}

"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";
import { GeneralProfileEditor } from "./GeneralProfileEditor";
import { PasswordChangeForm } from "./PasswordChangeForm";
import { Notice } from "@/components/ui/Notice";

export function ProfileContent() {
  const router = useRouter();
  const { status, user } = useAuthSession();

  useEffect(() => {
    if (status === "anonymous") router.replace("/login?next=/perfil");
  }, [status, router]);

  if (status === "checking") return <Notice title="Validando sesión" announce>Espera mientras comprobamos tu acceso.</Notice>;
  if (status === "unavailable") return <Notice tone="error" title="Servicio temporalmente no disponible" announce>No se pudo comprobar la sesión. Inténtalo más tarde.</Notice>;
  if (status === "anonymous" || !user) return <Notice title="Inicia sesión para continuar">Te enviaremos al acceso institucional.</Notice>;

  const general = user.role === "administrador_general";

  return (
    <div className="profile-stack">
      <section className="panel reserved-state">
        <p className="eyebrow">Cuenta</p>
        <h1 className="page-title">Perfil</h1>
        <dl className="profile-details">
          <div><dt>Correo institucional</dt><dd>{user.email}</dd></div>
          {user.displayName ? <div><dt>Nombre</dt><dd>{user.displayName}</dd></div> : null}
          <div><dt>Rol</dt><dd>{general ? "Administrador General" : user.role === "administrador" ? "Administrador" : "Usuario"}</dd></div>
          <div><dt>Ámbito</dt><dd>{general ? "CADE y PSDEL" : user.area}</dd></div>
        </dl>
        {user.role === "user" ? <Notice title="Restablecimiento de contraseña">Si necesitas una contraseña nueva, solicítala al administrador de tu ámbito. Al iniciar sesión tendrás que reemplazar la contraseña temporal.</Notice> : null}
      </section>
      {general ? <GeneralProfileEditor key={user.id} initialName={user.displayName ?? ""} /> : null}
      {general || user.role === "administrador" ? <PasswordChangeForm firstAccess={false} returnTo="/perfil" /> : null}
      <div className="action-row"><Link className="button button-secondary" href="/">Volver al inicio</Link></div>
    </div>
  );
}

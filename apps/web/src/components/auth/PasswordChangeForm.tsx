"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { psdelHome, authApi } from "@/lib/auth-api";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";

type PasswordChangeFormProps = { firstAccess: boolean; returnTo?: string };

export function PasswordChangeForm({ firstAccess, returnTo = "/" }: PasswordChangeFormProps) {
  const router = useRouter();
  const { signIn, beginWelcome } = useAuthSession();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    if (newPassword !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    if (currentPassword === newPassword) {
      setError("La contraseña nueva debe ser distinta de la actual.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await authApi.changePassword(firstAccess ? "/auth/password/first-change" : "/auth/password/change", currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      const destination = firstAccess && result.user.area === "PSDEL" ? psdelHome(result.user) : returnTo;
      if (firstAccess) beginWelcome(result.user, destination);
      else {
        signIn(result.user);
        if (destination === "/perfil") setSaved(true);
        else {
          router.replace(destination);
          router.refresh();
        }
      }
    } catch {
      setError("No se pudo cambiar la contraseña. Comprueba la contraseña actual e inténtalo de nuevo.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel auth-panel">
      <p className="eyebrow">Seguridad de la cuenta</p>
      {firstAccess
        ? <h1 className="page-title">Crea tu contraseña personal</h1>
        : <h2 className="panel-heading">Cambiar contraseña</h2>}
      {firstAccess ? <Notice title="Cambio requerido">Para continuar, cambia la credencial temporal por una propia. Después podrás acceder a las demás secciones.</Notice> : null}
      <p className="page-description">Usa al menos 12 caracteres. Se permiten frases largas y espacios.</p>
      {saved ? <Notice tone="success" title="Contraseña actualizada" announce>Tu nueva contraseña ya está activa.</Notice> : null}
      {error ? <Notice tone="error" title="No se pudo guardar el cambio" announce>{error}</Notice> : null}
      <form className="auth-form" onSubmit={handleSubmit}>
        <FormField label="Contraseña actual" type="password" name="current-password" autoComplete="current-password" maxLength={128} required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
        <FormField label="Contraseña nueva" type="password" name="new-password" autoComplete="new-password" minLength={12} maxLength={128} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
        <FormField label="Confirmar contraseña nueva" type="password" name="confirm-password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
        <div className="auth-form-actions"><Button type="submit" loading={submitting} disabled={!currentPassword || newPassword.length < 12 || confirmation.length < 12}>Guardar contraseña</Button></div>
      </form>
    </section>
  );
}

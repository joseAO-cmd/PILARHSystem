"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { authApi } from "@/lib/auth-api";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";

type PasswordRecoveryFormProps = { token: string };

export function PasswordRecoveryForm({ token }: PasswordRecoveryFormProps) {
  const [email, setEmail] = useState("");
  const [area, setArea] = useState<"CADE" | "PSDEL">("CADE");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await authApi.requestPasswordReset(area, email);
      setSent(true);
      setError(null);
    } catch {
      setError("No se pudo procesar la solicitud. Comprueba tu conexión e inténtalo de nuevo.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleComplete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password !== confirmation) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setSubmitting(true);
    try {
      await authApi.completePasswordReset(token, password);
      setPassword("");
      setConfirmation("");
      setCompleted(true);
    } catch {
      setError("El enlace venció o ya fue utilizado. Solicita uno nuevo.");
    } finally {
      setSubmitting(false);
    }
  }

  const hasToken = token.length > 0;

  return (
    <section className="panel auth-panel">
      <p className="eyebrow">Cuenta institucional</p>
      <h1 className="page-title">{hasToken ? "Crear una contraseña nueva" : "Recuperar contraseña"}</h1>
      {completed ? (
        <>
          <Notice tone="success" title="Contraseña actualizada" announce>Ya puedes iniciar sesión con tu nueva contraseña.</Notice>
          <div className="action-row"><Link className="button button-primary" href="/login">Ir a iniciar sesión</Link></div>
        </>
      ) : hasToken ? (
        <>
          <p className="page-description">Elige una contraseña de al menos 12 caracteres. El enlace se puede usar una sola vez.</p>
          {error ? <Notice tone="error" title="No se pudo actualizar" announce>{error}</Notice> : null}
          <form className="auth-form" onSubmit={handleComplete}>
            <FormField label="Contraseña nueva" type="password" name="new-password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} />
            <FormField label="Confirmar contraseña" type="password" name="confirm-password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
            <div className="auth-form-actions"><Button type="submit" loading={submitting} disabled={password.length < 12 || confirmation.length < 12}>Guardar contraseña</Button></div>
          </form>
        </>
      ) : sent ? (
        <>
          <Notice title="Revisa tu correo" announce>Si el correo corresponde a una cuenta habilitada, recibirás instrucciones si el servicio de correo está disponible. Revisa también la carpeta de correo no deseado.</Notice>
          <div className="action-row"><Link className="button button-secondary" href="/login">Volver a iniciar sesión</Link></div>
        </>
      ) : (
        <>
          <p className="page-description">Si eres Administrador General, puedes elegir CADE o PSDEL e ingresar tu correo de acceso. Si tienes una cuenta estándar, solicita a tu administrador que restablezca tu contraseña.</p>
          {error ? <Notice tone="error" title="No se pudo procesar la solicitud" announce>{error}</Notice> : null}
          <form className="auth-form" onSubmit={handleRequest}>
            <label className="field"><span className="field-label">Ámbito del administrador</span><select className="field-control" name="area" value={area} onChange={(event) => setArea(event.target.value as "CADE" | "PSDEL")}><option value="CADE">CADE</option><option value="PSDEL">PSDEL</option></select></label>
            <FormField label="Correo institucional" type="email" name="email" autoComplete="email" inputMode="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} />
            <div className="auth-form-actions"><Button type="submit" loading={submitting} disabled={!email.trim()}>Enviar instrucciones</Button><Link href="/login">Volver a iniciar sesión</Link></div>
          </form>
        </>
      )}
    </section>
  );
}

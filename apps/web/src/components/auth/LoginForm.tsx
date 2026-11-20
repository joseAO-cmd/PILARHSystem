"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ApiRequestError, authApi, generalAnalysisArea, generalAnalysisDestination, psdelHome } from "@/lib/auth-api";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";

export function LoginForm({ nextPath = "/" }: { nextPath?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [area, setArea] = useState<"CADE" | "PSDEL">(() => generalAnalysisArea(nextPath.split(/[?#]/, 1)[0]) ?? "CADE");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"credentials" | "service" | "rate-limit" | null>(null);
  const { signIn, beginWelcome } = useAuthSession();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await authApi.login(area, email, password);
      setPassword("");
      const signedInDestination = result.user.role === "administrador_general"
        ? generalAnalysisDestination(nextPath, area)
        : result.user.area === "PSDEL" ? psdelHome(result.user) : nextPath;
      const destination = result.user.mustChangePassword
        ? `/cambiar-contrasena?next=${encodeURIComponent(signedInDestination)}`
        : signedInDestination;
      if (result.user.mustChangePassword) {
        signIn(result.user);
        router.replace(destination);
        router.refresh();
      } else {
        beginWelcome(result.user, destination);
      }
    } catch (cause) {
      setPassword("");
      setError(cause instanceof ApiRequestError
        ? cause.status === 429 ? "rate-limit" : cause.status === 401 ? "credentials" : "service"
        : cause instanceof TypeError ? "service" : "credentials");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-login-layout">
      <Image className="auth-login-logo" src="/LogoPILARHplano.png" alt="PILARH · Autodesarrollo Regional" width={3000} height={2100} />
      <section className="panel auth-panel">
        <p className="eyebrow">Acceso institucional</p>
        <h1 className="page-title">Iniciar sesión</h1>
        <p className="page-description">Usa las credenciales que te proporcionó el administrador de tu ámbito.</p>
        {error === "credentials" ? <Notice tone="error" title="No se pudo iniciar sesión" announce>Revisa el correo y la contraseña e inténtalo de nuevo.</Notice> : null}
        {error === "rate-limit" ? <Notice tone="warning" title="Demasiados intentos" announce>Se alcanzó el límite de seguridad. Espera 15 minutos antes de volver a intentarlo. Si el acceso funciona, el primer ingreso te llevará al cambio de contraseña temporal.</Notice> : null}
        {error === "service" ? <Notice tone="error" title="Servicio temporalmente no disponible" announce>No se pudo conectar con el servicio de acceso. Inténtalo más tarde.</Notice> : null}
        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="field"><span className="field-label">Ámbito</span><select className="field-control" name="area" value={area} onChange={(event) => setArea(event.target.value as "CADE" | "PSDEL")}><option value="CADE">CADE</option><option value="PSDEL">PSDEL</option></select></label>
          <FormField
            label="Correo institucional"
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <FormField
            label="Contraseña"
            type="password"
            name="password"
            autoComplete="current-password"
            maxLength={128}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="auth-form-actions">
            <Button type="submit" loading={loading} disabled={!email.trim() || !password}>Entrar</Button>
            <Link href="/recuperar-contrasena">¿Olvidaste tu contraseña?</Link>
          </div>
        </form>
        <p className="auth-footnote">No hay autorregistro. Solicita una cuenta al administrador de tu ámbito.</p>
      </section>
    </div>
  );
}

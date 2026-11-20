"use client";

import { useState, type FormEvent } from "react";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { authApi } from "@/lib/auth-api";

export function GeneralProfileEditor({ initialName }: { initialName: string }) {
  const { signIn } = useAuthSession();
  const [displayName, setDisplayName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string }>();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFeedback(undefined);
    try {
      const { user } = await authApi.updateProfile(displayName.trim());
      signIn(user);
      setDisplayName(user.displayName ?? "");
      setFeedback({ tone: "success", text: "Tu nombre se guardó." });
    } catch (error) {
      setFeedback({ tone: "error", text: error instanceof Error ? error.message : "No se pudo guardar el perfil." });
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel auth-panel">
    <h2 className="panel-heading">Editar perfil</h2>
    <form className="auth-form" onSubmit={save}>
      <FormField label="Nombre para mostrar" name="display-name" autoComplete="name" value={displayName}
        onChange={event => setDisplayName(event.target.value)} minLength={2} maxLength={120} required />
      <div className="auth-form-actions"><Button type="submit" loading={saving} disabled={displayName.trim().length < 2}>Guardar perfil</Button></div>
    </form>
    {feedback ? <Notice tone={feedback.tone} title={feedback.tone === "success" ? "Perfil actualizado" : "No se pudo guardar el perfil"} announce>{feedback.text}</Notice> : null}
  </section>;
}

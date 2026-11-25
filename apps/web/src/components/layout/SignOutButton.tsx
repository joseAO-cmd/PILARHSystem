"use client";

import { useState } from "react";
import { useAuthSession } from "./AuthSessionProvider";

export function SignOutButton() {
  const { signOut } = useAuthSession();
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleSignOut() {
    setError(false);
    setPending(true);
    try {
      await signOut();
      window.location.replace("/login");
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <div>
      <button className="nav-link nav-button" type="button" onClick={handleSignOut} disabled={pending}>{pending ? "Cerrando sesión…" : "Cerrar sesión"}</button>
      {error ? <p className="field-error" role="alert">No se pudo cerrar la sesión. Inténtalo de nuevo.</p> : null}
    </div>
  );
}

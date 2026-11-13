"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthSession } from "./AuthSessionProvider";

export function SignOutButton() {
  const { signOut } = useAuthSession();
  const router = useRouter();
  const [error, setError] = useState(false);

  async function handleSignOut() {
    setError(false);
    try {
      await signOut();
      router.replace("/login");
      router.refresh();
    } catch {
      setError(true);
    }
  }

  return (
    <div>
      <button className="nav-link nav-button" type="button" onClick={handleSignOut}>Cerrar sesión</button>
      {error ? <p className="field-error" role="alert">No se pudo cerrar la sesión. Inténtalo de nuevo.</p> : null}
    </div>
  );
}

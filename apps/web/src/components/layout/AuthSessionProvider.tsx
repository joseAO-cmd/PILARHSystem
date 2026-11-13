"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { authApi, type SignedInUser } from "@/lib/auth-api";

type SessionState =
  | { status: "checking"; user: null }
  | { status: "anonymous"; user: null }
  | { status: "unavailable"; user: null }
  | { status: "authenticated"; user: SignedInUser };

type AuthSessionContextValue = SessionState & { refresh: () => Promise<void>; signOut: () => Promise<void> };

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: "checking", user: null });

  const refresh = useCallback(async () => {
    try {
      const result = await authApi.me();
      setSession({ status: "authenticated", user: result.user });
    } catch (error) {
      setSession(error instanceof Error && error.message === "La sesión no es válida o venció."
        ? { status: "anonymous", user: null }
        : { status: "unavailable", user: null });
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const signOut = useCallback(async () => {
    await authApi.logout();
    setSession({ status: "anonymous", user: null });
  }, []);

  return (
    <AuthSessionContext.Provider value={{ ...session, refresh, signOut }}>
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession(): AuthSessionContextValue {
  const session = useContext(AuthSessionContext);
  if (!session) throw new Error("useAuthSession debe estar dentro de AuthSessionProvider.");
  return session;
}

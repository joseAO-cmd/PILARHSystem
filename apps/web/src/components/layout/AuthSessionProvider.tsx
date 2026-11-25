"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiRequestError, authApi, type SignedInUser } from "@/lib/auth-api";
import { clearPreloadedGets } from "@/lib/preload-cache";

type SessionState =
  | { status: "checking"; user: null }
  | { status: "anonymous"; user: null }
  | { status: "unavailable"; user: null }
  | { status: "authenticated"; user: SignedInUser };

export type WelcomeTransition = { user: SignedInUser; destination: string };
type AuthSessionContextValue = SessionState & { sessionNotice: string | null; welcome: WelcomeTransition | null; refresh: () => Promise<void>; signIn: (user: SignedInUser) => void; beginWelcome: (user: SignedInUser, destination: string) => void; finishWelcome: () => void; signOut: () => Promise<void> };

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>({ status: "checking", user: null });
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [welcome, setWelcome] = useState<WelcomeTransition | null>(null);
  const sessionRevision = useRef(0);

  const refresh = useCallback(async () => {
    const revision = ++sessionRevision.current;
    try {
      const result = await authApi.me();
      if (revision !== sessionRevision.current) return;
      setSession({ status: "authenticated", user: result.user });
      setSessionNotice(null);
    } catch (error) {
      if (revision !== sessionRevision.current) return;
      const hasNoSession = (error instanceof ApiRequestError && error.status === 401)
        || (error instanceof Error && error.message === "La sesión no es válida o venció.");
      if (hasNoSession) {
        setSession({ status: "anonymous", user: null });
        setSessionNotice(null);
      } else {
        setSession({ status: "unavailable", user: null });
        setSessionNotice(error instanceof ApiRequestError
          ? error.message
          : "No se pudo conectar con el servidor. Comprueba que estés en la misma red y vuelve a intentarlo.");
      }
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const signOut = useCallback(async () => {
    await authApi.logout();
    sessionRevision.current++;
    clearPreloadedGets();
    setWelcome(null);
    setSession({ status: "checking", user: null });
    setSessionNotice(null);
  }, []);

  const signIn = useCallback((user: SignedInUser) => {
    sessionRevision.current++;
    setSession({ status: "authenticated", user });
    setSessionNotice(null);
  }, []);

  const beginWelcome = useCallback((user: SignedInUser, destination: string) => {
    clearPreloadedGets();
    signIn(user);
    setWelcome({ user, destination });
  }, [signIn]);

  const finishWelcome = useCallback(() => setWelcome(null), []);

  return (
    <AuthSessionContext.Provider value={{ ...session, sessionNotice, welcome, refresh, signIn, beginWelcome, finishWelcome, signOut }}>
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession(): AuthSessionContextValue {
  const session = useContext(AuthSessionContext);
  if (!session) throw new Error("useAuthSession debe estar dentro de AuthSessionProvider.");
  return session;
}

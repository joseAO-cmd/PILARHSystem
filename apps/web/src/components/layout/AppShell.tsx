"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { Notice } from "@/components/ui/Notice";
import { safeLocalPath } from "@/lib/safe-local-path";
import { MobileNavigation } from "./MobileNavigation";
import { PrimaryNavigation } from "./PrimaryNavigation";
import { RouteFocusManager } from "./RouteFocusManager";
import { AuthSessionProvider, useAuthSession } from "./AuthSessionProvider";
import { SessionIndicator } from "./SessionIndicator";
import { ThemeToggle } from "./ThemeToggle";
import { RouteLoadingOverlay } from "./RouteLoadingOverlay";
import { ScrollEdgeShadows } from "./ScrollEdgeShadows";
import { PostLoginWelcome } from "./PostLoginWelcome";

type AppShellProps = { children: ReactNode };

export function AppShell({ children }: AppShellProps) {
  return (
    <AuthSessionProvider>
      <SessionAwareShell>{children}</SessionAwareShell>
    </AuthSessionProvider>
  );
}

function SessionAwareShell({ children }: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { status, user, welcome, sessionNotice, finishWelcome } = useAuthSession();
  const isLogin = pathname === "/login";
  const isRecovery = pathname === "/recuperar-contrasena";
  const isAuthPage = isLogin || isRecovery;
  const mustChangePassword = status === "authenticated" && Boolean(user?.mustChangePassword);
  const isPasswordChange = pathname === "/cambiar-contrasena";
  const connectionNotice = status === "unavailable" && sessionNotice
    ? <div className="auth-connection-notice"><Notice title="No se pudo verificar la sesión" tone="error" announce>{sessionNotice}</Notice></div>
    : null;

  useEffect(() => {
    if (welcome) {
      if (pathname !== "/login" && pathname !== "/cambiar-contrasena") finishWelcome();
      return;
    }
    if ((status === "anonymous" || status === "unavailable") && !isAuthPage) {
      const returnPath = safeLocalPath(`${window.location.pathname}${window.location.search}`);
      router.replace(`/login?next=${encodeURIComponent(returnPath)}`);
      return;
    }

    if (status === "authenticated" && isLogin) {
      const nextPath = safeLocalPath(new URLSearchParams(window.location.search).get("next"));
      router.replace(mustChangePassword ? `/cambiar-contrasena?next=${encodeURIComponent(nextPath)}` : nextPath);
      return;
    }

    if (status === "authenticated" && user?.area === "PSDEL" && pathname === "/") {
      router.replace("/psdel/analisis");
      return;
    }

    if (status === "authenticated" && mustChangePassword && !isPasswordChange && !isRecovery) {
      const returnPath = safeLocalPath(`${window.location.pathname}${window.location.search}`);
      router.replace(`/cambiar-contrasena?next=${encodeURIComponent(returnPath)}`);
    }
  }, [finishWelcome, isAuthPage, isLogin, isPasswordChange, isRecovery, mustChangePassword, pathname, router, status, user, welcome]);

  if (isRecovery) return <AuthOnlyLayout>{children}</AuthOnlyLayout>;

  if (welcome) return <PostLoginWelcome transition={welcome} onComplete={() => router.replace(welcome.destination)} />;

  if (status === "checking") return <AuthOnlyLayout><SessionValidation /></AuthOnlyLayout>;
  if (status === "authenticated" && isLogin) return <AuthOnlyLayout><Notice title="Abriendo tu espacio" announce>Te dirigimos a los módulos autorizados.</Notice></AuthOnlyLayout>;

  if (status === "anonymous" || status === "unavailable") {
    if (isLogin) return <AuthOnlyLayout>{connectionNotice}{children}</AuthOnlyLayout>;
    return <AuthOnlyLayout>{connectionNotice}<LoginForm nextPath={safeLocalPath(pathname)} /></AuthOnlyLayout>;
  }

  if (mustChangePassword && isPasswordChange) return <AuthOnlyLayout>{children}</AuthOnlyLayout>;
  if (mustChangePassword) return <AuthOnlyLayout><Notice title="Actualizando acceso" announce>Te dirigimos al cambio de contraseña obligatorio.</Notice></AuthOnlyLayout>;

  return (
    <>
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <div className="app-shell">
        <aside className="sidebar">
          <nav className="sidebar-nav" aria-label="Navegación principal"><PrimaryNavigation /></nav>
        </aside>
        <div className="app-main-column">
          <header className="site-header">
            <Link className="site-brand header-brand" href={user?.area === "PSDEL" ? "/psdel/analisis" : "/"} aria-label="DataComprehensiveMonitoring, inicio">
              <span className="brand-image-frame"><Image src="/LogoPILARHplano.png" alt="" width={3000} height={2100} sizes="56px" /></span>
              <span className="min-w-0"><span className="brand-title block">Registro de monitoreo</span><span className="brand-caption block">{user?.area ?? ""}</span></span>
            </Link>
            <div className="header-actions"><SessionIndicator /><ThemeToggle /></div>
          </header>
          <MobileNavigation>
            <PrimaryNavigation />
          </MobileNavigation>
          <main key={pathname} id="main-content" className="main-content" tabIndex={-1}>{children}</main>
          <footer className="site-footer">Sistema interno de monitoreo · Interfaz base</footer>
        </div>
      </div>
      <RouteLoadingOverlay />
      <ScrollEdgeShadows />
      <RouteFocusManager />
    </>
  );
}

function AuthOnlyLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-screen">
      <div className="auth-screen-theme"><ThemeToggle /></div>
      {children}
    </main>
  );
}

function SessionValidation() {
  return <p className="auth-session-validation" role="status" aria-live="polite">Verificando sesión…</p>;
}

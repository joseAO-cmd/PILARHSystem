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
  const { status, user } = useAuthSession();
  const isLogin = pathname === "/login";
  const isRecovery = pathname === "/recuperar-contrasena";
  const isAuthPage = isLogin || isRecovery;
  const mustChangePassword = status === "authenticated" && Boolean(user?.mustChangePassword);
  const isPasswordChange = pathname === "/cambiar-contrasena";

  useEffect(() => {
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

    if (status === "authenticated" && mustChangePassword && !isPasswordChange && !isRecovery) {
      const returnPath = safeLocalPath(`${window.location.pathname}${window.location.search}`);
      router.replace(`/cambiar-contrasena?next=${encodeURIComponent(returnPath)}`);
    }
  }, [isAuthPage, isLogin, isPasswordChange, isRecovery, mustChangePassword, router, status]);

  if (isRecovery) return <AuthOnlyLayout>{children}</AuthOnlyLayout>;

  if (status === "checking") return <AuthOnlyLayout><SessionValidation /></AuthOnlyLayout>;
  if (status === "authenticated" && isLogin) return <AuthOnlyLayout><Notice title="Abriendo tu espacio" announce>Te dirigimos a los módulos autorizados.</Notice></AuthOnlyLayout>;

  if (status === "anonymous" || status === "unavailable") {
    if (isLogin) return <AuthOnlyLayout>{children}</AuthOnlyLayout>;
    return <AuthOnlyLayout><LoginForm nextPath={safeLocalPath(pathname)} /></AuthOnlyLayout>;
  }

  if (mustChangePassword && isPasswordChange) return <AuthOnlyLayout>{children}</AuthOnlyLayout>;
  if (mustChangePassword) return <AuthOnlyLayout><Notice title="Actualizando acceso" announce>Te dirigimos al cambio de contraseña obligatorio.</Notice></AuthOnlyLayout>;

  return (
    <>
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <div className="app-shell">
        <aside className="sidebar">
          <Link className="site-brand sidebar-brand" href="/" aria-label="DataComprehensiveMonitoring, inicio">
            <span className="brand-image-frame">
              <Image src="/LogoPILARHplano.png" alt="" width={3000} height={2100} sizes="60px" />
            </span>
            <span className="min-w-0">
              <span className="brand-title block">Registro de monitoreo</span>
              <span className="brand-caption block">DataComprehensiveMonitoring</span>
            </span>
          </Link>
          <nav className="sidebar-nav" aria-label="Navegación principal"><PrimaryNavigation /></nav>
        </aside>
        <div className="app-main-column">
          <header className="site-header"><div className="header-actions"><SessionIndicator /><ThemeToggle /></div></header>
          <MobileNavigation>
            <Link className="site-brand mobile-brand" href="/" aria-label="DataComprehensiveMonitoring, inicio">
              <span className="brand-image-frame"><Image src="/LogoPILARHplano.png" alt="" width={3000} height={2100} sizes="48px" /></span>
              <span className="min-w-0"><span className="brand-title block">Registro de monitoreo</span><span className="brand-caption block">DataComprehensiveMonitoring</span></span>
            </Link>
            <PrimaryNavigation />
          </MobileNavigation>
          <main id="main-content" className="main-content" tabIndex={-1}>{children}</main>
          <footer className="site-footer">Sistema interno de monitoreo · Interfaz base</footer>
        </div>
      </div>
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

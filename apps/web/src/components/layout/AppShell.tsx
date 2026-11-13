import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { MobileNavigation } from "./MobileNavigation";
import { PrimaryNavigation } from "./PrimaryNavigation";
import { RouteFocusManager } from "./RouteFocusManager";
import { AuthSessionProvider } from "./AuthSessionProvider";
import { SessionIndicator } from "./SessionIndicator";
import { ThemeToggle } from "./ThemeToggle";

type AppShellProps = { children: ReactNode };

export function AppShell({ children }: AppShellProps) {
  return (
    <>
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <AuthSessionProvider>
      <div className="app-shell">
        <aside className="sidebar">
          <Link className="site-brand sidebar-brand" href="/" aria-label="DataComprehensiveMonitoring, inicio">
            <span className="brand-image-frame">
              <Image src="/LogoPILARHplano.png" alt="" width={3000} height={2100} preload sizes="60px" />
            </span>
            <span className="min-w-0">
              <span className="brand-title block">Registro de monitoreo</span>
              <span className="brand-caption block">DataComprehensiveMonitoring</span>
            </span>
          </Link>
          <nav className="sidebar-nav" aria-label="Navegación principal">
            <PrimaryNavigation />
          </nav>
        </aside>
        <div className="app-main-column">
          <header className="site-header">
            <div className="header-actions">
              <SessionIndicator />
              <ThemeToggle />
            </div>
          </header>
          <MobileNavigation>
            <Link className="site-brand mobile-brand" href="/" aria-label="DataComprehensiveMonitoring, inicio">
              <span className="brand-image-frame">
                <Image src="/LogoPILARHplano.png" alt="" width={3000} height={2100} sizes="48px" />
              </span>
              <span className="min-w-0">
                <span className="brand-title block">Registro de monitoreo</span>
                <span className="brand-caption block">DataComprehensiveMonitoring</span>
              </span>
            </Link>
            <PrimaryNavigation />
          </MobileNavigation>
          <main id="main-content" className="main-content" tabIndex={-1}>{children}</main>
          <footer className="site-footer">Sistema interno de monitoreo · Interfaz base</footer>
        </div>
      </div>
      </AuthSessionProvider>
      <RouteFocusManager />
    </>
  );
}

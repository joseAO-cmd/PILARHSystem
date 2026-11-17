import type { Metadata, Viewport } from "next";
import "../design-system/base.css";
import "../design-system/components.css";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: {
    default: "Registro de monitoreo | PILARH",
    template: "%s | Registro de monitoreo",
  },
  description: "Sistema interno para el registro y análisis de actividades de monitoreo.",
  icons: { icon: "/LogoPILARHplano.png", shortcut: "/LogoPILARHplano.png", apple: "/LogoPILARHplano.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F4F0" },
    { media: "(prefers-color-scheme: dark)", color: "#101820" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}

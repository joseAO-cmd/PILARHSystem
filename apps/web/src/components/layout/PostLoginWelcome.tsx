"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cadeDashboardPath, canAccessPsdelModule, generalAnalysisArea, psdelAnalysisPages, type SignedInUser } from "@/lib/auth-api";
import { clearPreloadedGets, preloadGetPaths } from "@/lib/preload-cache";
import type { WelcomeTransition } from "./AuthSessionProvider";
import { AnimatedBrandLogo } from "./AnimatedBrandLogo";

const CADE_ROUTES = [cadeDashboardPath, "/actividades", "/personas", "/grupos", "/participaciones/crear", "/evidencias", "/indicadores", "/analisis/reportes", "/observaciones", "/analisis/grupos", "/calidad", "/proyectos", "/administracion/catalogos", "/administracion/usuarios", "/perfil"];
const GENERAL_ROUTES = [cadeDashboardPath, "/indicadores", "/analisis/reportes", "/observaciones", "/analisis/grupos", "/calidad", ...psdelAnalysisPages.map(({ href }) => href)];
function psdelRoutes(user: SignedInUser) {
  return [
    "/perfil",
    ...(canAccessPsdelModule(user, "gag") ? ["/psdel/grupos", "/psdel/registro/gag"] : []),
    ...(canAccessPsdelModule(user, "education") ? ["/psdel/jornadas", "/psdel/registro/education"] : []),
    ...(canAccessPsdelModule(user, "rse") ? ["/psdel/rse", "/psdel/registro/rse"] : []),
    ...(user.role === "administrador" || user.psdelModule ? ["/psdel/analisis", "/psdel/reportes"] : []),
    ...(user.role === "administrador" ? ["/administracion/usuarios", "/psdel/configuracion"] : []),
  ];
}
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8101/api";

function displayName(user: SignedInUser) {
  if (user.displayName) return user.displayName;
  const localPart = user.email.split("@")[0] || user.email;
  return localPart.replace(/[._-]+/g, " ").replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase("es"));
}

function preloadPaths(user: SignedInUser, destination: string) {
  if (user.role === "administrador_general") {
    return generalAnalysisArea(destination.split(/[?#]/, 1)[0]) === "CADE" ? ["/analysis/dashboard"] : [];
  }
  if (user.area === "PSDEL") return [];
  return [
    "/projects?status=all&page=1", "/activities?status=all&page=1", "/people?status=all&page=1", "/groups?status=all&page=1",
    "/analysis/dashboard", "/groups/opinions", "/reports/activities?page=1",
    "/catalogs?type=activity_type",
    "/catalogs?type=modality",
    "/catalogs?type=sex", "/catalogs?type=evidence_type", "/catalogs?type=evidence_status",
    "/indicators",
    ...(user.role === "administrador" ? ["/roster/groups", "/admin/accounts?status=all&page=1"] : []),
  ];
}

export function PostLoginWelcome({ transition, onComplete }: { transition: WelcomeTransition; onComplete: () => void }) {
  const router = useRouter();
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [preloadWarning, setPreloadWarning] = useState(false);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  useEffect(() => {
    let disposed = false;
    let completionTimer: number | undefined;
    clearPreloadedGets();
    const routes = transition.user.role === "administrador_general" ? GENERAL_ROUTES : transition.user.area === "PSDEL" ? psdelRoutes(transition.user) : CADE_ROUTES;
    for (const path of routes) router.prefetch(path);

    const dataPaths = preloadPaths(transition.user, transition.destination);
    let finished = 0;
    void preloadGetPaths(API_BASE_URL, dataPaths, () => {
      finished += 1;
      if (!disposed) setProgress(Math.round((finished / dataPaths.length) * 100));
    }).then((failed) => {
      if (disposed) return;
      setReady(true);
      setPreloadWarning(failed > 0);
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      completionTimer = window.setTimeout(() => completeRef.current(), reducedMotion ? 0 : 250);
    });

    return () => {
      disposed = true;
      window.clearTimeout(completionTimer);
    };
  }, [router, transition.destination, transition.user]);

  const status = preloadWarning ? "Algunos módulos terminarán de cargar al abrirse." : ready ? "Entrando a tu espacio." : "Cargando módulos y preparando tu espacio.";
  return (
    <main className="post-login-welcome" aria-labelledby="post-login-title">
      <section className="post-login-card">
        <p className="eyebrow">PILARH · {transition.user.role === "administrador_general" ? "Administrador General" : transition.user.area}</p>
        <h1 id="post-login-title">BIENVENIDO {displayName(transition.user)}</h1>
        <p className="post-login-message">ESTAMOS PREPARANDO TODO PARA QUE TU EXPERIENCIA SEA LA MEJOR!!</p>
        <AnimatedBrandLogo priority />
        <div className="post-login-progress" role="progressbar" aria-label="Preparación de módulos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span className="post-login-progress-value" style={{ width: `${progress}%` }} />
        </div>
        <p className="post-login-status" role="status" aria-live="polite">{status} <span>{ready ? 100 : progress}%</span></p>
      </section>
    </main>
  );
}

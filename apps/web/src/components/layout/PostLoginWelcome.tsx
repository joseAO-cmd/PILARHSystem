"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { SignedInUser } from "@/lib/auth-api";
import { clearPreloadedGets, preloadGetPaths } from "@/lib/preload-cache";
import type { WelcomeTransition } from "./AuthSessionProvider";

const CADE_ROUTES = ["/", "/actividades", "/personas", "/grupos", "/participaciones/crear", "/evidencias", "/indicadores", "/analisis/reportes", "/analisis/asistencia", "/observaciones", "/analisis/grupos", "/calidad", "/proyectos", "/administracion/catalogos", "/administracion/padron", "/administracion/usuarios", "/perfil"];
const PSDEL_ROUTES = ["/psdel/analisis", "/psdel/gags", "/psdel/jornadas", "/administracion/usuarios", "/perfil"];
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8101/api";
const MINIMUM_WELCOME_MS = 15_000;

function displayName(user: SignedInUser) {
  const localPart = user.email.split("@")[0] || user.email;
  return localPart.replace(/[._-]+/g, " ").replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase("es"));
}

function preloadPaths(user: SignedInUser) {
  if (user.area === "PSDEL") return [
    "/psdel/summary", "/psdel/gags?search=", "/psdel/pgags?search=", "/psdel/participants?search=",
    "/psdel/sessions?search=", "/psdel/retired-groups?search=",
  ];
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
  const [exiting, setExiting] = useState(false);
  const [preloadWarning, setPreloadWarning] = useState(false);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  useEffect(() => {
    let disposed = false;
    const startedAt = Date.now();
    clearPreloadedGets();
    const routes = transition.user.area === "PSDEL" ? PSDEL_ROUTES : CADE_ROUTES;
    let finished = 0;
    const dataPaths = preloadPaths(transition.user);
    const total = routes.length + dataPaths.length;
    const tick = () => { finished += 1; if (!disposed) setProgress(Math.min(80, Math.round((finished / total) * 80))); };

    const routeJobs = routes.map(async (path) => {
      router.prefetch(path);
      tick();
    });
    const apiJob = preloadGetPaths(API_BASE_URL, dataPaths, tick);

    void Promise.allSettled([...routeJobs, apiJob]).then(async (jobs) => {
      const preloadResult = jobs.at(-1);
      const remaining = Math.max(0, MINIMUM_WELCOME_MS - (Date.now() - startedAt));
      const failed = preloadResult?.status === "fulfilled" && typeof preloadResult.value === "number" ? preloadResult.value : dataPaths.length;
      setPreloadWarning(failed > 0);
      if (remaining) {
        const waitStartedAt = Date.now();
        while (Date.now() - waitStartedAt < remaining) {
          await new Promise((resolve) => window.setTimeout(resolve, Math.min(200, remaining - (Date.now() - waitStartedAt))));
          if (disposed) return;
          const elapsed = Date.now() - startedAt;
          setProgress(Math.min(99, Math.max(80, 80 + Math.floor((elapsed / MINIMUM_WELCOME_MS) * 19))));
        }
      }
      if (disposed) return;
      setReady(true);
      setProgress(100);
      setPreloadWarning(failed > 0);
      window.setTimeout(() => {
        if (disposed) return;
        setExiting(true);
        window.setTimeout(() => { if (!disposed) completeRef.current(); }, 750);
      }, 250);
    });

    return () => { disposed = true; };
  }, [router, transition.user]);

  const status = ready ? "Todo está listo. Entrando a tu espacio…" : preloadWarning ? "Algunos módulos terminarán de cargar al abrirse…" : "Cargando módulos y preparando tu espacio…";
  return (
    <main className={`post-login-welcome${exiting ? " is-exiting" : ""}`} aria-labelledby="post-login-title">
      <section className="post-login-card">
        <p className="eyebrow">PILARH · {transition.user.area}</p>
        <h1 id="post-login-title">BIENVENIDO {displayName(transition.user)}</h1>
        <p className="post-login-message">ESTAMOS PREPARANDO TODO PARA QUE TU EXPERIENCIA SEA LA MEJOR!!</p>
        <div className="post-login-logo" aria-hidden="true">
          <svg className="post-login-svg-defs" aria-hidden="true" focusable="false"><defs><filter id="post-login-logo-outline-filter" x="-3%" y="-3%" width="106%" height="106%"><feMorphology in="SourceAlpha" operator="dilate" radius="3" result="expanded" /><feComposite in="expanded" in2="SourceAlpha" operator="out" result="outline" /><feFlood floodColor="#4b5d68" result="outline-color" /><feComposite in="outline-color" in2="outline" operator="in" /></filter></defs></svg>
          <Image className="post-login-logo-outline" src="/LogoPILARHplano.png" alt="" width={3000} height={2100} priority />
          <Image className="post-login-logo-trace" src="/LogoPILARHplano.png" alt="" width={3000} height={2100} priority />
          <Image className="post-login-logo-color" src="/LogoPILARHplano.png" alt="" width={3000} height={2100} priority />
        </div>
        <div className="post-login-progress" role="progressbar" aria-label="Preparación de módulos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span className="post-login-progress-value" style={{ width: `${progress}%` }} />
        </div>
        <p className="post-login-status" role="status" aria-live="polite">{status} <span>{ready ? 100 : progress}%</span></p>
      </section>
    </main>
  );
}

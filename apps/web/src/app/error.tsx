"use client";

import Link from "next/link";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="panel reserved-state" role="alert">
      <p className="eyebrow">Estado del sistema</p>
      <h1 className="page-title">Algo salió mal</h1>
      <p className="page-description">Intenta cargar esta pantalla otra vez. Si el problema continúa, contacta al administrador.</p>
      <div className="action-row">
        <button className="button button-primary" type="button" onClick={reset}>Intentar de nuevo</button>
        <Link className="button button-secondary" href="/">Volver al inicio</Link>
      </div>
    </section>
  );
}

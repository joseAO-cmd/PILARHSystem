import Link from "next/link";

export default function NotFound() {
  return (
    <section className="panel reserved-state">
      <p className="eyebrow">Error 404</p>
      <h1 className="page-title">No encontramos esta página</h1>
      <p className="page-description">Revisa la dirección o vuelve al inicio.</p>
      <div className="action-row"><Link className="button button-primary" href="/">Ir al inicio</Link></div>
    </section>
  );
}

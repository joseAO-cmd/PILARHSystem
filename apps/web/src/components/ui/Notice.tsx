import type { ReactNode } from "react";

type NoticeProps = {
  title: string;
  children: ReactNode;
  announce?: boolean;
  tone?: "info" | "success" | "warning" | "error";
};

const toneLabels = {
  info: "Información",
  success: "Éxito",
  warning: "Atención",
  error: "Error",
};

export function Notice({ title, children, announce = false, tone = "info" }: NoticeProps) {
  const role = announce ? (tone === "error" ? "alert" : "status") : "note";
  return (
    <section className={`notice notice-${tone}`} role={role} aria-live={announce ? (tone === "error" ? "assertive" : "polite") : undefined}>
      <span className="notice-label">{toneLabels[tone]}</span>
      <div>
        <h2 className="notice-title">{title}</h2>
        <p className="notice-copy">{children}</p>
      </div>
    </section>
  );
}

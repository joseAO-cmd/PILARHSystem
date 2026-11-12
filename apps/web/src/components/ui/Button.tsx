import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
  loading?: boolean;
  children: ReactNode;
};

export function Button({ variant = "primary", loading = false, disabled, type = "button", children, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`button ${variant === "primary" ? "button-primary" : "button-secondary"}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? "Procesando…" : children}
    </button>
  );
}

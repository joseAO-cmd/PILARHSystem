"use client";

import { useState } from "react";
import { ApiRequestError } from "@/lib/auth-api";
import { ConfirmationDialog } from "./ConfirmationDialog";

export function isClientRequestError(cause: unknown): cause is ApiRequestError {
  return cause instanceof ApiRequestError && cause.status >= 400 && cause.status < 500;
}

export function FormErrorDialog({ message, onClose }: { message: string | null; onClose: () => void }) {
  return <ConfirmationDialog open={message !== null} role="alertdialog" title="Revisa el registro"
    description={message ?? ""} confirmLabel="Volver al formulario" cancelLabel={null}
    onConfirm={onClose} onCancel={onClose} />;
}

export function useFormErrorDialog(setInlineError: (message: string) => void) {
  const [message, setMessage] = useState<string | null>(null);

  function reportFormError(cause: unknown, fallback: string) {
    if (isClientRequestError(cause)) setMessage(cause.message || fallback);
    else setInlineError(cause instanceof Error && cause.message ? cause.message : fallback);
  }

  return { reportFormError, formErrorDialog: <FormErrorDialog message={message} onClose={() => setMessage(null)} /> };
}

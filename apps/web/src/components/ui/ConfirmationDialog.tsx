"use client";

import { useEffect, useId, useRef } from "react";

type ConfirmationDialogProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string | null;
  destructive?: boolean;
  role?: "alertdialog";
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancelar",
  destructive = false,
  role,
  onConfirm,
  onCancel,
}: ConfirmationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="confirmation-dialog"
      role={role}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); onCancel(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}
    >
      <h2 id={titleId} className="panel-heading">{title}</h2>
      <p id={descriptionId} className="page-description">{description}</p>
      <div className="action-row">
        {cancelLabel ? <button className="button button-secondary" type="button" onClick={onCancel}>{cancelLabel}</button> : null}
        <button className={`button ${destructive ? "button-danger" : "button-primary"}`} type="button" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}

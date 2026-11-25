"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { Indicator } from "@/lib/registry-api";

export function ParticipantObservationDialog({ open, personName, value, onSave, onCancel }: { open: boolean; personName: string; value: string; onSave: (value: string) => void; onCancel: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open, value]);
  return <dialog ref={dialogRef} className="confirmation-dialog" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onCancel(); }} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <h2 id={titleId} className="panel-heading">Observaciones del participante</h2>
    <p className="page-description">{personName}</p>
    <label className="field"><span className="field-label">Observación</span><textarea className="field-control field-textarea" rows={5} maxLength={5000} value={draft} onChange={(event) => setDraft(event.target.value)} /></label>
    <div className="action-row"><Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button><Button type="button" onClick={() => onSave(draft.trim())}>Guardar</Button></div>
  </dialog>;
}

export function IndicatorSelectionDialog({ open, indicators, value, onSave, onCancel }: { open: boolean; indicators: Indicator[]; value: string[]; onSave: (value: string[]) => void; onCancel: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open, value]);
  return <dialog ref={dialogRef} className="confirmation-dialog" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onCancel(); }} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
    <h2 id={titleId} className="panel-heading">Seleccionar indicadores</h2>
    <p className="page-description">Puedes relacionar varios indicadores con una misma actividad.</p>
    {indicators.length ? <div className="assignment-options">{indicators.map((indicator) => <label className="assignment-option" key={indicator.id}><input type="checkbox" checked={draft.includes(indicator.id)} onChange={(event) => setDraft((current) => event.target.checked ? [...new Set([...current, indicator.id])] : current.filter((id) => id !== indicator.id))} /><span>{indicator.name} · {indicator.unit}</span></label>)}</div> : <p className="registry-empty-state">No hay indicadores activos para este proyecto.</p>}
    <div className="action-row"><Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button><Button type="button" onClick={() => onSave(draft)}>Aplicar selección</Button></div>
  </dialog>;
}

export function MissingFieldsDialog({ fields, onDismiss, onClose }: { fields: string[]; onDismiss: () => void; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const open = fields.length > 0;
  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && dialog && !dialog.open) dialog.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return <dialog ref={dialogRef} className="confirmation-dialog" role="alertdialog" aria-labelledby={titleId} aria-describedby={descriptionId} onClose={onClose} onCancel={(event) => { event.preventDefault(); onDismiss(); }}>
    <h2 id={titleId} className="panel-heading">Completa la información obligatoria</h2>
    <p id={descriptionId} className="page-description">Antes de continuar, revisa estos campos:</p>
    <ul>{fields.map((field) => <li key={field}>{field}</li>)}</ul>
    <div className="action-row"><Button type="button" onClick={onDismiss}>Entendido</Button></div>
  </dialog>;
}

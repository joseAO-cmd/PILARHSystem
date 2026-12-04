"use client";

import { useEffect, useState } from "react";
import { registryApi, type AssignableUser } from "@/lib/registry-api";
import { Notice } from "@/components/ui/Notice";

export function AssignmentPicker({ value, onChange, enabled, loadUsers = registryApi.assignableUsers }: {
  value: string[]; onChange: (ids: string[]) => void; enabled: boolean; loadUsers?: () => Promise<AssignableUser[]>;
}) {
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void loadUsers().then((result) => { if (!cancelled) setUsers(result); }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "No se pudieron cargar las cuentas para asignar.");
    });
    return () => { cancelled = true; };
  }, [enabled, loadUsers]);

  if (!enabled) return null;
  return (
    <fieldset className="assignment-picker">
      <legend>Compartir con usuarios del ámbito (opcional)</legend>
      <p className="field-helper">Sólo las cuentas seleccionadas podrán consultar y editar este registro junto con su creador.</p>
      {error ? <Notice tone="error" title="No se cargaron las cuentas">{error}</Notice> : null}
      {users.length ? <div className="assignment-options">{users.map((user) => <label className="assignment-option" key={user.id}><input type="checkbox" checked={value.includes(user.id)} onChange={(event) => onChange(event.target.checked ? [...new Set([...value, user.id])] : value.filter((id) => id !== user.id))} /><span>{user.email}</span></label>)}</div> : <p className="field-helper">No hay otras cuentas estándar habilitadas en este ámbito.</p>}
    </fieldset>
  );
}

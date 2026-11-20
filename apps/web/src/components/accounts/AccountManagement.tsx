"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuthSession } from "@/components/layout/AuthSessionProvider";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { FormField } from "@/components/ui/FormField";
import { Notice } from "@/components/ui/Notice";
import { authApi, psdelModuleLabels, type AccountPage, type ManagedAccount, type PsdelModule } from "@/lib/auth-api";

type PendingAction = { account: ManagedAccount; kind: "disable" | "reactivate" } | null;

function PsdelModuleField({ value, onChange }: { value: PsdelModule | ""; onChange: (value: PsdelModule | "") => void }) {
  return <label className="field">
    <span className="field-label">Módulo PSDEL (obligatorio)</span>
    <select className="field-control" required value={value} onChange={(event) => onChange(event.target.value as PsdelModule | "")}>
      <option value="">Selecciona un módulo</option>
      <option value="education">{psdelModuleLabels.education}</option>
      <option value="gag">{psdelModuleLabels.gag}</option>
      <option value="rse">{psdelModuleLabels.rse}</option>
    </select>
  </label>;
}

export function AccountManagement() {
  const router = useRouter();
  const { status, user } = useAuthSession();
  const [result, setResult] = useState<AccountPage | null>(null);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [accountStatus, setAccountStatus] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);
  const [newModule, setNewModule] = useState<PsdelModule | "">("");
  const [editModule, setEditModule] = useState<PsdelModule | "">("");
  const [newEmail, setNewEmail] = useState("");
  const [editing, setEditing] = useState<ManagedAccount | null>(null);
  const [editEmail, setEditEmail] = useState("");
  const [pending, setPending] = useState<PendingAction>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetAccount, setResetAccount] = useState<ManagedAccount | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    try {
      setResult(await authApi.listAccounts(search, accountStatus, page));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo cargar la lista de cuentas.");
    } finally {
      setLoading(false);
    }
  }, [accountStatus, page, search]);

  useEffect(() => {
    if (status === "anonymous") router.replace("/login?next=/administracion/usuarios");
  }, [status, router]);

  useEffect(() => {
    if (status === "authenticated" && user?.role !== "administrador") router.replace("/acceso-denegado");
  }, [status, user, router]);

  useEffect(() => {
    if (status === "authenticated" && user?.role === "administrador") void loadAccounts();
  }, [status, user, loadAccounts]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const created = await authApi.createAccount(newEmail, newPassword, user?.area === "PSDEL" ? newModule || undefined : undefined);
      setNewPassword("");
      setNewEmail("");
      setNewModule("");
      setPage(1);
      setSearch("");
      setSearchInput("");
      setAccountStatus("all");
      setMessage(`Se creó la cuenta ${created.account.email}. Comparte la contraseña temporal directamente con la persona.`);
      await loadAccounts();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo crear la cuenta.");
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      await authApi.updateAccountEmail(editing.id, editEmail, user?.area === "PSDEL" ? editModule || undefined : undefined);
      setMessage("Se actualizó la cuenta.");
      setEditing(null);
      await loadAccounts();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo actualizar la cuenta.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmAction() {
    if (!pending) return;
    const action = pending;
    setPending(null);
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await authApi.setAccountActive(action.account.id, action.kind === "reactivate");
      setMessage(action.kind === "disable" ? "Se deshabilitó la cuenta. Sus registros se conservarán." : "Se reactivó la cuenta.");
      await loadAccounts();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo completar el cambio.");
    } finally {
      setSaving(false);
    }
  }

  async function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetAccount) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const { account } = await authApi.resetAccountPassword(resetAccount.id, resetPassword);
      setResetPassword("");
      setResetAccount(null);
      setMessage(`Se actualizó la contraseña de ${account.email}. Deberá cambiarla al iniciar sesión.`);
      await loadAccounts();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo actualizar la contraseña.");
    } finally {
      setSaving(false);
    }
  }

  const columns: DataTableColumn<ManagedAccount>[] = [
    { key: "email", header: "Correo institucional" },
    ...(user?.area === "PSDEL" ? [{ key: "psdelModule", header: "Módulo", render: (account: ManagedAccount) => account.role === "administrador" ? "Todos" : account.psdelModule ? psdelModuleLabels[account.psdelModule] : "Sin asignar" }] : []),
    { key: "role", header: "Rol", render: (account) => account.role === "administrador" ? "Administrador" : "Usuario" },
    { key: "isActive", header: "Estado", render: (account) => <span className={`status-pill ${account.isActive ? "status-active" : "status-inactive"}`}>{account.isActive ? "Habilitada" : "Deshabilitada"}</span> },
    { key: "id", header: "Acciones", render: (account) => account.role === "user" ? (
      <div className="account-row-actions">
        <button className="button button-secondary" type="button" onClick={() => { setEditing(account); setEditEmail(account.email); setEditModule(account.psdelModule ?? ""); }}>{user?.area === "PSDEL" ? "Editar cuenta" : "Editar correo"}</button>
        {account.isActive ? <button className="button button-secondary" type="button" onClick={() => { setResetAccount(account); setResetPassword(""); }}>Cambiar contraseña</button> : null}
        <button className={account.isActive ? "button button-danger" : "button button-secondary"} type="button" onClick={() => setPending({ account, kind: account.isActive ? "disable" : "reactivate" })}>{account.isActive ? "Deshabilitar" : "Reactivar"}</button>
      </div>
    ) : <span className="field-helper">Cuenta protegida</span> },
  ];

  if (status === "checking") return <Notice title="Validando sesión">Espera mientras comprobamos tu acceso.</Notice>;
  if (status === "unavailable") return <Notice tone="error" title="Servicio temporalmente no disponible">No se pudo comprobar la sesión. Inténtalo más tarde.</Notice>;
  if (status !== "authenticated" || user?.role !== "administrador") return <Notice title="Comprobando permisos">Te enviaremos al acceso correspondiente.</Notice>;

  return (
    <div className="account-management">
      <header className="page-header">
        <p className="eyebrow">Administración · {user.area}</p>
        <h1 className="page-title">Cuentas de usuario</h1>
        <p className="page-description">Administra sólo las cuentas de tu ámbito. Los cambios de acceso no eliminan los registros que ya se guardaron.</p>
      </header>

      {error ? <Notice tone="error" title="No se pudo completar la operación" announce>{error}</Notice> : null}
      {message ? <Notice tone="success" title="Cambio guardado" announce>{message}</Notice> : null}

      <section className="panel" aria-labelledby="create-account-title">
        <h2 id="create-account-title" className="panel-heading">Crear cuenta estándar</h2>
        <p className="panel-description">La cuenta se asignará a {user.area} y deberá cambiar su contraseña temporal al iniciar sesión.</p>
        <form className="account-create-form" onSubmit={handleCreate}>
          <FormField label="Correo institucional" type="email" name="new-account-email" autoComplete="off" maxLength={254} required value={newEmail} onChange={(event) => setNewEmail(event.target.value)} />
          <FormField label="Contraseña temporal" type="password" name="new-account-password" autoComplete="new-password" minLength={12} maxLength={128} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} helperText="Mínimo 12 caracteres." />
          {user.area === "PSDEL" ? <PsdelModuleField value={newModule} onChange={setNewModule} /> : null}
          <Button type="submit" loading={saving} disabled={!newEmail.trim()}>Crear cuenta</Button>
        </form>
      </section>

      <section className="panel" aria-labelledby="account-list-title">
        <div className="account-list-heading"><div><h2 id="account-list-title" className="panel-heading">Cuentas de {user.area}</h2><p className="panel-description">{result ? `${result.total} cuentas en este ámbito` : "Cargando cuentas…"}</p></div><Button variant="secondary" onClick={() => void loadAccounts()} loading={loading}>Actualizar</Button></div>
        <form className="account-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(searchInput.trim()); }}>
          <FormField label="Buscar por correo" type="search" name="account-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} />
          <div className="field"><label className="field-label" htmlFor="account-status">Estado</label><select id="account-status" className="field-control" value={accountStatus} onChange={(event) => { setAccountStatus(event.target.value as typeof accountStatus); setPage(1); }}><option value="all">Todas</option><option value="active">Habilitadas</option><option value="inactive">Deshabilitadas</option></select></div>
          <Button type="submit" variant="secondary">Buscar</Button>
        </form>
        <DataTable caption={`Cuentas del ámbito ${user.area}`} columns={columns} rows={result?.items ?? []} rowKey={(account) => account.id} emptyMessage={loading ? "Cargando cuentas…" : "No hay cuentas que coincidan con los filtros."} />
        {result && result.total > result.pageSize ? <nav className="account-pagination" aria-label="Paginación de cuentas"><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button><span>Página {result.page} de {Math.ceil(result.total / result.pageSize)}</span><Button variant="secondary" disabled={page * result.pageSize >= result.total} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></nav> : null}
      </section>

      {editing ? (
        <section className="panel" aria-labelledby="edit-account-title">
          <h2 id="edit-account-title" className="panel-heading">Editar correo de usuario</h2>
          <form className="account-create-form" onSubmit={handleEdit}>
            <FormField label="Correo institucional" type="email" name="edit-account-email" maxLength={254} required value={editEmail} onChange={(event) => setEditEmail(event.target.value)} />
            {user.area === "PSDEL" ? <PsdelModuleField value={editModule} onChange={setEditModule} /> : null}
            <div className="action-row"><Button type="submit" loading={saving}>Guardar cambios</Button><Button variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button></div>
          </form>
        </section>
      ) : null}

      {resetAccount ? <section className="panel" aria-labelledby="reset-account-title">
        <h2 id="reset-account-title" className="panel-heading">Cambiar contraseña de {resetAccount.email}</h2>
        <p className="panel-description">Al guardar, se cerrarán las sesiones de esta cuenta.</p>
        <form className="account-create-form" onSubmit={handleReset}>
          <FormField label="Nueva contraseña temporal" type="password" name="account-reset-password" autoComplete="new-password" minLength={12} maxLength={128} required value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} helperText="Mínimo 12 caracteres." />
          <div className="action-row"><Button type="submit" loading={saving}>Guardar contraseña</Button><Button type="button" variant="secondary" disabled={saving} onClick={() => { setResetAccount(null); setResetPassword(""); }}>Cancelar</Button></div>
        </form>
      </section> : null}

      <ConfirmationDialog
        open={pending !== null}
        title={pending?.kind === "disable" ? "Deshabilitar cuenta" : "Reactivar cuenta"}
        description={pending?.kind === "disable" ? `Se impedirá el acceso de ${pending?.account.email} y se cerrarán sus sesiones. Sus registros se conservarán.` : `Se volverá a habilitar ${pending?.account.email}. Sus registros anteriores seguirán disponibles.`}
        confirmLabel={pending?.kind === "disable" ? "Deshabilitar cuenta" : "Reactivar cuenta"}
        destructive={pending?.kind === "disable"}
        onConfirm={() => void confirmAction()}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}

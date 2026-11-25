import pg from "pg";

const { Client } = pg;
const accounts = {
  CADE: { database: "DATABASE_URL", area: "CADE", role: "administrador", target: "INITIAL_ADMIN_CADE_EMAIL" },
  PSDEL: { database: "PSDEL_DATABASE_URL", area: "PSDEL", role: "administrador", target: "INITIAL_ADMIN_PSDEL_EMAIL" },
  GENERAL: { database: "DATABASE_URL", area: "CADE", role: "administrador_general", target: "INITIAL_GENERAL_ADMIN" },
};

class ConfigurationError extends Error {}

function readEmail(key) {
  const email = process.env[key]?.trim().normalize("NFC").toLowerCase() ?? "";
  if (!/^[^\s@]+@pilarh\.org$/.test(email) || email.length > 254) {
    throw new ConfigurationError(`Configura un correo institucional válido en ${key}.`);
  }
  return email;
}

function databaseClient(key) {
  if (!process.env[key]) throw new ConfigurationError(`Configura ${key}.`);
  return new Client({ connectionString: process.env[key], connectionTimeoutMillis: 5000 });
}

async function updateEmail(scope) {
  if (!Object.hasOwn(accounts, scope)) throw new ConfigurationError("Indica CADE, PSDEL o GENERAL.");
  const account = accounts[scope];
  const previous = readEmail(`PREVIOUS_ADMIN_${scope}_EMAIL`);
  const target = readEmail(account.target);
  if (previous === target) throw new ConfigurationError("Los correos anterior y nuevo deben ser distintos.");

  if (scope === "GENERAL") {
    const psdel = databaseClient("PSDEL_DATABASE_URL");
    try {
      await psdel.connect();
      const conflict = await psdel.query("SELECT 1 FROM public.users WHERE lower(email) = $1", [target]);
      if (conflict.rowCount) throw new ConfigurationError("El correo nuevo del Administrador General ya pertenece a una cuenta PSDEL.");
    } finally {
      await psdel.end();
    }
  }

  const db = databaseClient(account.database);
  try {
    await db.connect();
    await db.query("BEGIN");
    await db.query("LOCK TABLE public.users IN SHARE ROW EXCLUSIVE MODE");
    const { rows } = await db.query(
      "SELECT id, email, role, area FROM public.users WHERE lower(email) IN ($1, $2)",
      [previous, target],
    );
    const [user] = rows;
    if (rows.length !== 1 || user.role !== account.role || user.area !== account.area) {
      throw new ConfigurationError("No se identificó una única cuenta con el rol y ámbito esperados. Verifica el correo anterior y los conflictos con el nuevo.");
    }
    if (user.email !== target) {
      await db.query(
        `UPDATE public.users
         SET email = $1, updated_at = now(),
             credential_version = credential_version + 1, reset_version = reset_version + 1
         WHERE id = $2`,
        [target, user.id],
      );
    }
    await db.query("COMMIT");
    console.log(user.email === target ? `${scope}: correo ya actualizado.` : `${scope}: correo actualizado.`);
  } finally {
    // Al cerrar la conexión, PostgreSQL revierte cualquier transacción pendiente.
    await db.end();
  }
}

updateEmail(process.argv[2]).catch((error) => {
  console.error(error instanceof ConfigurationError ? error.message : "No se pudo actualizar el correo. Verifica la conexión, los permisos y las migraciones de la base.");
  process.exitCode = 1;
});

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = public;

DO $$
DECLARE
  owner_id uuid;
  record_table text;
  updated_count bigint;
BEGIN
  SELECT id INTO STRICT owner_id
    FROM users
    WHERE area = 'CADE' AND lower(email) = 'dlopez@pilarh.org'
    FOR KEY SHARE;

  -- Keep the set of existing records stable until the correction commits.
  LOCK TABLE activities, catalog_items, evidences, group_opinions, indicators,
    local_groups, manual_roster_memberships, participations, people, projects
    IN SHARE ROW EXCLUSIVE MODE;

  FOREACH record_table IN ARRAY ARRAY[
    'activities', 'catalog_items', 'evidences', 'group_opinions', 'indicators',
    'local_groups', 'manual_roster_memberships', 'participations', 'people', 'projects'
  ] LOOP
    EXECUTE format(
      'UPDATE %I SET created_by_id = $1 WHERE area = ''CADE'' AND created_by_id IS DISTINCT FROM $1',
      record_table
    ) USING owner_id;
    GET DIAGNOSTICS updated_count = ROW_COUNT;
    RAISE NOTICE '%: % registros reasignados', record_table, updated_count;
  END LOOP;
EXCEPTION
  WHEN no_data_found THEN
    RAISE EXCEPTION 'La cuenta dlopez@pilarh.org no existe en CADE.';
  WHEN too_many_rows THEN
    RAISE EXCEPTION 'Hay varias cuentas CADE para dlopez@pilarh.org.';
END;
$$;

COMMIT;

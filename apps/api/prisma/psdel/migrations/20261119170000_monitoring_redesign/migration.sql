ALTER TYPE "PsdelModule" ADD VALUE 'rse';

CREATE TABLE "monitoring_records" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(24) NOT NULL,
    "data" JSONB NOT NULL,
    "created_by_id" UUID,
    "parent_id" UUID,
    "amount" DECIMAL(16,2),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "monitoring_records_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "monitoring_records_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "monitoring_records_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "monitoring_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "monitoring_records_kind_check" CHECK ("kind" IN ('gag-project', 'gag-activity', 'gag-person', 'education-activity', 'education-person', 'rse-provider', 'rse-investment', 'rse-project', 'rse-beneficiary', 'indicator', 'catalog')),
    CONSTRAINT "monitoring_records_parent_check" CHECK (("parent_id" IS NOT NULL) = ("kind" IN ('gag-activity', 'rse-investment', 'rse-project', 'rse-beneficiary')) OR ("kind" IN ('gag-person', 'education-person'))),
    CONSTRAINT "monitoring_records_amount_check" CHECK (("amount" IS NOT NULL) = ("kind" IN ('rse-investment', 'rse-project')) AND ("amount" IS NULL OR "amount" >= 0)
    )
);

CREATE INDEX "monitoring_records_kind_archived_at_idx" ON "monitoring_records"("kind", "archived_at");
CREATE INDEX "monitoring_records_parent_id_archived_at_idx" ON "monitoring_records"("parent_id", "archived_at");
CREATE UNIQUE INDEX "monitoring_records_active_catalog_code" ON "monitoring_records" (("data"->>'category'), ("data"->>'code')) WHERE "kind" = 'catalog' AND "archived_at" IS NULL;

INSERT INTO "monitoring_records" ("id", "kind", "data", "updated_at")
SELECT gen_random_uuid(), 'catalog', jsonb_build_object('category', category, 'code', code, 'label', label), CURRENT_TIMESTAMP
FROM (VALUES
    ('quarter','Q1','Primer trimestre'), ('quarter','Q2','Segundo trimestre'),
    ('quarter','Q3','Tercer trimestre'), ('quarter','Q4','Cuarto trimestre'),
    ('group','GAG','GAG'), ('group','PGAG','PGAG'),
    ('weekday','monday','Lunes'), ('weekday','tuesday','Martes'), ('weekday','wednesday','Miércoles'),
    ('weekday','thursday','Jueves'), ('weekday','friday','Viernes'), ('weekday','saturday','Sábado'), ('weekday','sunday','Domingo'),
    ('sex','female','Mujer'), ('sex','male','Hombre'), ('sex','other','Otro'),
    ('ethnicity','lenca','Lenca'), ('ethnicity','maya-chorti','Maya Chortí'), ('ethnicity','garifuna','Garífuna'),
    ('ethnicity','miskitu','Miskitu'), ('ethnicity','pech','Pech'), ('ethnicity','tawahka','Tawahka'),
    ('ethnicity','tolupan','Tolupán'), ('ethnicity','nahua','Nahua'), ('ethnicity','isleno','Negro de habla inglesa'),
    ('ethnicity','other','Otro'),
    ('disability','none','Ninguna'), ('disability','physical','Física'), ('disability','visual','Visual'),
    ('disability','hearing','Auditiva'), ('disability','intellectual','Intelectual'), ('disability','other','Otra'),
    ('measurement','people','Personas'), ('measurement','attendance','Asistencias'),
    ('measurement','activities','Actividades'), ('measurement','projects','Proyectos'),
    ('segment','male','Hombre'), ('segment','female','Mujer'), ('segment','all','Todos'),
    ('unit','people','Personas'), ('unit','attendance','Asistencias'), ('unit','activities','Actividades'), ('unit','projects','Proyectos'),
    ('area','gag','GAG y PGAG'), ('area','education','Jornadas'), ('area','rse','RSE')
) AS seed(category, code, label);

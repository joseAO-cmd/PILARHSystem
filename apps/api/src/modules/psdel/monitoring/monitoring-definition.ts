export const areas = { gag: "GAG y PGAG", education: "Educación Financiera", rse: "RSE" } as const;
export type Area = keyof typeof areas;
export type Values = Record<string, string | number>;

export const departments = [
  "Atlántida", "Choluteca", "Colón", "Comayagua", "Copán", "Cortés", "El Paraíso",
  "Francisco Morazán", "Gracias a Dios", "Intibucá", "Islas de la Bahía", "La Paz", "Lempira",
  "Ocotepeque", "Olancho", "Santa Bárbara", "Valle", "Yoro",
];

export const catalogLabels = {
  extraActivityType: "Tipos de actividad extra", extraModality: "Modalidades de actividades extras", extraOrganization: "Organizaciones de actividades extras",
  quarter: "Trimestres", group: "Tipos de grupo", weekday: "Días de reunión", sex: "Sexo",
  ethnicity: "Pueblos y etnias", disability: "Discapacidad", benefit: "Tipos de beneficio",
  measurement: "Unidades de medida", segment: "Segmentos por sexo", area: "Áreas de PSDEL",
} as const;
export type Category = keyof typeof catalogLabels;
export const fixedCatalogCodes: Record<string, Record<string, string>> = {
  quarter: { Q1: "Primer trimestre", Q2: "Segundo trimestre", Q3: "Tercer trimestre", Q4: "Cuarto trimestre" },
  group: { GAG: "GAG", PGAG: "PGAG" },
  sex: { male: "Hombre", female: "Mujer", other: "Otro" },
  measurement: { people: "Personas", attendance: "Asistencias", activities: "Actividades", projects: "Proyectos" },
  segment: { male: "Hombre", female: "Mujer", all: "Todos" },
  area: areas,
};

type FieldType = "text" | "note" | "date" | "time" | "integer" | "decimal" | "money" | "email" | "tel" | "department" | "catalog" | "reference";
export type Field = { key: string; label: string; type: FieldType; required?: boolean; section?: string; category?: Category; reference?: Kind; min?: number; max?: number };
const field = (key: string, label: string, type: FieldType = "text", options: Partial<Field> = {}): Field => ({ key, label, type, ...options });
const required = { required: true };
const sections = (section: string, fields: Field[]) => fields.map((item) => ({ ...item, section }));
const catalog = (key: string, label: string, category: Category, options: Partial<Field> = {}) => field(key, label, "catalog", { category, ...options });
const reference = (label: string, kind: Kind, options: Partial<Field> = {}) => field("parentId", label, "reference", { reference: kind, ...options });
const department = field("department", "Departamento", "department");
const notes = field("notes", "Observaciones", "note", { section: "Observaciones" });
const firstName = field("firstName", "Nombre", "text", required);
const lastName = field("lastName", "Apellido", "text", required);
const phone = field("phone", "Teléfono", "tel");
const sex = catalog("sex", "Sexo", "sex");
const municipality = field("municipality", "Municipio");
const beneficiaryFields = [
  field("firstName", "Nombre / institución", "text", required), field("contactName", "Nombre de enlace"),
  field("dni", "DNI / RTN"), phone, field("community", "Comunidad / Barrio / aldea o caserío"),
  sex, field("age", "Edad", "integer", { max: 125 }),
];
const rseNotes = sections("Observaciones y descripciones", [field("description", "Descripción", "note"), notes]);
const emblematicFields = sections("Actividades emblemáticas", [
  field("emblematicName", "Nombre de la actividad emblemática"), field("emblematicLocation", "Ubicación exacta"),
  field("emblematicActivity", "Descripción de la actividad realizada", "note"),
]);
const community = field("community", "Comunidad / Caserío");

export const kinds = [
  "gag-project", "gag-activity", "gag-person", "education-activity", "education-person", "rse-provider",
  "rse-investment", "rse-project", "rse-activity", "rse-beneficiary", "gag-emblematic", "indicator", "catalog", "extra-person",
] as const;
export type Kind = typeof kinds[number];
export const forms: Record<Kind, { title: string; area?: Area; fields: Field[] }> = {
  "extra-person": { title: "Persona · Proyectos extras", fields: [
    ...sections("Datos personales", [firstName, lastName, field("dni", "DNI"), sex, field("age", "Edad", "integer", { max: 125 })]),
    ...sections("Información de contacto", [phone, field("email", "Correo electrónico", "email")]),
    ...sections("Ubicación", [department, municipality, community]), notes,
  ] },
  "gag-project": { title: "Proyecto trimestral · GAG y PGAG", area: "gag", fields: [
    field("name", "Nombre del proyecto trimestral", "text", required), catalog("quarter", "Trimestre", "quarter", required),
    field("year", "Año", "integer", { ...required, min: 1900, max: 9999 }), { ...department, ...required },
    field("lead", "Encargada del proyecto", "text", required), field("promoter", "Organización promotora", "text", required),
    field("startDate", "Fecha de inicio", "date"), field("endDate", "Fecha de finalización", "date"),
  ] },
  "gag-activity": { title: "Actividad · GAG y PGAG", area: "gag", fields: [
    reference("Proyecto trimestral", "gag-project", required), catalog("group", "Tipo de grupo", "group", required),
    field("name", "Nombre de la actividad", "text", required), field("volunteer", "Voluntaria", "text", required),
    { ...department, ...required }, { ...municipality, ...required }, field("community", "Barrio o Caserío"),
    field("groupsVisited", "Grupos visitados", "integer"), field("groupsClosed", "Grupos desintegrados", "integer"),
    field("women", "Participaciones de mujeres", "integer", required), field("girls", "Niñas totales", "integer"),
    field("boys", "Niños totales", "integer"),
    field("savings", "Ahorro", "decimal"), field("loans", "Préstamo", "decimal"), field("interest", "Intereses", "decimal"),
    ...emblematicFields, notes,
  ] },
  "gag-emblematic": { title: "Actividad emblemática", area: "gag", fields: [
    reference("Actividad", "gag-activity", required), ...emblematicFields, notes,
  ] },
  "gag-person": { title: "Persona · GAG y PGAG", area: "gag", fields: [
    ...sections("Actividad", [reference("Seleccionar actividad", "gag-activity")]),
    ...sections("Datos personales", [firstName, lastName, field("groupName", "Grupo"), field("dni", "DNI"), sex, field("age", "Edad", "integer", { max: 125 }),
      catalog("ethnicity", "Pueblo / Etnia", "ethnicity"), catalog("disability", "Discapacidad", "disability")]),
    ...sections("Información de contacto", [phone, field("email", "Correo electrónico", "email")]),
    ...sections("Ubicación", [department, municipality, community]), notes,
  ] },
  "education-activity": { title: "Actividad · " + areas.education, area: "education", fields: [
    field("name", "Nombre de actividad", "text", required), field("date", "Fecha de actividad", "date", required),
    { ...department, ...required }, municipality, community, field("lead", "Encargado", "text", required), notes,
  ] },
  "education-person": { title: "Persona · " + areas.education, area: "education", fields: [
    ...sections("Actividad", [reference("Seleccionar actividad", "education-activity")]),
    ...sections("Datos personales", [firstName, lastName, sex, field("age", "Edad", "integer", { max: 125 }), phone, { ...department, ...required }, municipality, field("economicActivity", "Actividad económica")]),
  ] },
  "rse-provider": { title: "Donante · RSE", area: "rse", fields: [
    field("name", "Nombre del donante", "text", required), { ...department, ...required },
    field("rtn", "RTN del donante"), field("representative", "Representante"),
  ] },
  "rse-investment": { title: "Control monetario · RSE", area: "rse", fields: [
    reference("Donante", "rse-provider", required), field("name", "Nombre de inversión", "text", required),
    field("date", "Fecha de apoyo monetario", "date", required), field("amount", "Inversión monetaria", "money", required),
    field("purpose", "Finalidad de inversión", "note", required), notes,
  ] },
  "rse-project": { title: "Proyecto · RSE", area: "rse", fields: [
    ...sections("Datos generales", [reference("Inversión monetaria", "rse-investment", required),
      field("name", "Nombre de proyecto", "text", required), field("startDate", "Inicio de proyecto", "date", required),
      field("endDate", "Finalización de proyecto", "date", required), catalog("benefit", "Tipo de beneficio", "benefit"),
      { ...department, ...required }, municipality, field("amount", "Inversión monetaria asignada", "money")]),
    ...sections("Datos del beneficiario", beneficiaryFields), ...rseNotes,
  ] },
  "rse-beneficiary": { title: "Beneficiario · RSE", area: "rse", fields: [
    reference("Proyecto", "rse-project", required), ...beneficiaryFields, ...rseNotes,
  ] },
  "rse-activity": { title: "Actividad · RSE", area: "rse", fields: [
    reference("Proyecto", "rse-project", required), field("date", "Fecha de actividad", "date", required),
    field("lead", "Encargado", "text", required), field("amount", "Monto ejecutado", "money", required),
    ...rseNotes,
  ] },
  indicator: { title: "Indicador", fields: [
    field("name", "Nombre del indicador", "text", required), catalog("area", "Área", "area", required),
    field("date", "Fecha", "date", required), catalog("measurement", "Unidad de medida", "measurement", required),
    catalog("segment", "Segmento por sexo", "segment"), field("goal", "Meta", "integer", { ...required, min: 1 }),
    field("description", "Descripción", "note"),
  ] },
  catalog: { title: "Opción de configuración", fields: [field("label", "Nombre de la opción", "text", required)] },
};

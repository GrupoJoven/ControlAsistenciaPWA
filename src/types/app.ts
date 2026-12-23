/**
 * Las pantallas de la app. La lista es de verdad, no solo un tipo, porque hay
 * una prueba que la recorre para comprobar que ninguna se queda sin regla de
 * permisos en src/app/navigation.ts. `View` se deriva de ella, así que el tipo
 * y la lista no pueden separarse.
 *
 * Este módulo no importa nada a propósito: lo importa medio proyecto.
 */
export const TODAS_LAS_VISTAS = [
  "dashboard",
  "school-calendar",
  "attendance",
  "history",
  "group-history",
  "students",
  "services",
  "incidents",
  "coordinator-groups",
  "coordinator-edit-groups",
  "agenda",
  "reports",
  "class-days",
  "catechists",
  "catechist-attendance",
  "family-contact",
  "family-inbox",
  "super-inbox-communion",
  "super-inbox-postcommunion",
  "super-inbox-preconfirmation",
  "super-inbox-confirmation",
  "super-inbox-camino-preconfirmation",
  "super-inbox-camino-confirmation",
  "super-coordinators",
  "drive",
  "account",
  "my-account",
] as const;

export type View = (typeof TODAS_LAS_VISTAS)[number];

export type GroupCatechistLink = {
  group_id: string;
  profile_id: string;
};

export type SchoolName = {
  id: string;
  name: string;
};

export type BirthdayInfo = {
  id: string;
  name: string;
  age: number;
};

export type StudentBirthdayInfo = {
  student_id: string;
  student_name: string;
  age: number;
  group_id: string;
};

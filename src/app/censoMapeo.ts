/**
 * La traducción entre una fila de `students` y un `Student` de la app.
 *
 * Va en su propio módulo, separado de `censo.ts`, por una razón concreta:
 * `src/lib/supabaseClient.ts` lanza al importarse si no hay
 * VITE_SUPABASE_URL, así que cualquier módulo que lo importe -- aunque sea de
 * paso -- no se puede cargar en una prueba. Esto no importa nada, así que sí.
 *
 * Es también la mitad interesante. El mapeo estaba en tres sitios
 * (`loaders.loadStudents`, `addStudent` y `updateStudent`) y los tres eran
 * algo distintos; las escrituras, en cambio, eran todas iguales.
 */
import type { Student } from "../../types";

/**
 * Las columnas que la app usa de `students`. Van aquí y no en `censo.ts`
 * porque tienen que cuadrar con el mapeo de abajo: si se añade una columna,
 * los dos cambios están a la vista el uno del otro.
 */
export const COLUMNAS = `
  id,
  name,
  gender,
  dni,
  email,
  parent_email,
  school,
  birth_date,
  group_id,
  photo_path,
  student_public_access(public_id)
`;

type AccesoPublico = { public_id?: string | null };

/** Una fila de `students` tal como la devuelve Supabase. */
export interface FilaDeAlumno {
  id: string;
  name?: string | null;
  gender?: string | null;
  dni?: string | null;
  email?: string | null;
  parent_email?: string | null;
  school?: string | null;
  birth_date?: string | null;
  group_id?: string | null;
  photo_path?: string | null;
  student_public_access?: AccesoPublico | AccesoPublico[] | null;
}

/**
 * De fila a alumno.
 *
 * No pone la foto: eso pide firmar una URL, que es una llamada. La ruta sale
 * de `rutaDeFoto` y la foto la pone quien lea. Tampoco trae el histórico de
 * asistencia, que es otra tabla.
 */
export const filaAAlumno = (fila: FilaDeAlumno): Student => {
  const acceso = Array.isArray(fila.student_public_access)
    ? fila.student_public_access[0]
    : fila.student_public_access;

  return {
    id: fila.id,
    publicId: acceso?.public_id ?? "",
    name: fila.name ?? "",
    gender: fila.gender ?? "",
    dni: fila.dni ?? "",
    email: fila.email ?? "",
    parentEmail: fila.parent_email ?? "",
    // "" y no null: es lo que dice el tipo Student, y nadie lo compara con
    // null. loaders devolvía null, que además era un error de tipos.
    school: fila.school ?? "",
    birthDate: fila.birth_date ? String(fila.birth_date).slice(0, 10) : "",
    groupId: fila.group_id ?? "",
    photo: undefined,
    attendanceHistory: [],
  };
};

export const rutaDeFoto = (fila: FilaDeAlumno): string | null =>
  fila.photo_path ?? null;

/**
 * De alumno a fila. El vacío se guarda como `null`, no como "": en la base de
 * datos "sin colegio" es `null`, y así una cadena en blanco no cuenta como un
 * colegio llamado "".
 *
 * No incluye `photo_path` ni el identificador público: la foto tiene su propia
 * escritura y el identificador lo pone la base de datos.
 */
export const alumnoAFila = (alumno: Student) => ({
  name: alumno.name,
  dni: alumno.dni || null,
  gender: alumno.gender || null,
  email: alumno.email || null,
  parent_email: alumno.parentEmail || null,
  school: (alumno.school ?? "").trim() || null,
  birth_date: alumno.birthDate || null,
  group_id: alumno.groupId || null,
});

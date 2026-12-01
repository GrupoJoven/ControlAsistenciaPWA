/**
 * El censo: los catecúmenos, que viven en la tabla `students`.
 *
 * Este módulo es el **único** que escribe en esa tabla. Antes había dos
 * escritores: App.tsx para los datos del alumno y StudentList.tsx para
 * `photo_path`. No se pisaban porque el payload de App no incluía
 * `photo_path`, que es suerte y no diseño.
 *
 * El mapeo fila<->alumno está en `censoMapeo.ts`, que no importa nada y por
 * eso se puede probar. Aquí solo quedan las llamadas.
 *
 * Lo que este módulo **no** hace:
 *
 * - avisar al usuario. Devuelve `Resultado` y de eso se encarga App, por un
 *   solo sitio.
 * - mirar si hay conexión. La puerta está en App, una sola, porque la
 *   conexión es estado de la app y no de los datos.
 * - escribir en `student_attendance`. Es otra tabla con otro dueño; quien
 *   guarda un alumno y su asistencia hace dos llamadas y se entera de las dos.
 */
import { supabase } from "../lib/supabaseClient";
import { signMediaUrl } from "../lib/media";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import type { Student } from "../../types";
import { bien, mal, type Resultado } from "./resultado";
import { COLUMNAS, alumnoAFila, filaAAlumno, rutaDeFoto } from "./censoMapeo";
import type { FilaDeAlumno } from "./censoMapeo";

export { alumnoAFila, filaAAlumno, rutaDeFoto } from "./censoMapeo";
export type { FilaDeAlumno } from "./censoMapeo";

/**
 * El censo entero. Si Supabase no contesta se devuelve la última copia
 * guardada, que es lo que permite abrir la app sin conexión.
 *
 * Era `loaders.loadStudents`. Se ha traído aquí para que la tabla tenga un
 * solo módulo, lecturas y escrituras juntas.
 */
export const leerCenso = async (): Promise<Student[]> => {
  try {
    const { data, error } = await supabase.from("students").select(COLUMNAS);

    if (error) throw error;

    const alumnos = await Promise.all(
      (data ?? []).map(async (fila: any) => ({
        ...filaAAlumno(fila),
        photo: await signMediaUrl(rutaDeFoto(fila)),
      }))
    );

    await saveOfflineData("students", alumnos);
    return alumnos;
  } catch (error) {
    console.warn(
      "No se pudieron cargar students desde Supabase, intentando offline",
      error
    );

    const guardado = await getOfflineData<Student[]>("students");
    return guardado?.data ?? [];
  }
};

/**
 * Cuántos alumnos tiene un grupo. Lo pregunta `removeGroup` antes de borrarlo,
 * porque un grupo con alumnos no se borra. Es una lectura del censo, así que
 * vive aquí: el módulo de grupos no tiene por qué saber cómo se llama la
 * columna que los une.
 */
export const contarAlumnosDeGrupo = async (
  groupId: string
): Promise<Resultado<number>> => {
  const { count, error } = await supabase
    .from("students")
    .select("*", { count: "exact", head: true })
    .eq("group_id", groupId);

  if (error) {
    return mal("Error comprobando alumnos del grupo: " + error.message);
  }

  return bien(count ?? 0);
};

export const crearAlumno = async (
  alumno: Student
): Promise<Resultado<Student>> => {
  const { data, error } = await supabase
    .from("students")
    .insert(alumnoAFila(alumno))
    .select(COLUMNAS)
    .single();

  if (error) return mal("Error al crear catecúmeno: " + error.message);

  return bien(filaAAlumno(data as FilaDeAlumno));
};

/**
 * El DNI **no se actualiza**, y es deliberado: solo se pide al dar de alta
 * (StudentList lo exige en el formulario de alta y después lo muestra sin
 * poder editarlo), así que la pantalla no tiene por dónde cambiarlo. El día
 * que la tenga, se añade aquí.
 */
export const actualizarAlumno = async (
  alumno: Student
): Promise<Resultado<Student>> => {
  const { dni: _noSeToca, ...fila } = alumnoAFila(alumno);

  const { data, error } = await supabase
    .from("students")
    .update(fila)
    .eq("id", alumno.id)
    .select(COLUMNAS)
    .single();

  if (error) return mal("Error al actualizar catecúmeno: " + error.message);

  return bien(filaAAlumno(data as FilaDeAlumno));
};

export const borrarAlumno = async (id: string): Promise<Resultado<string>> => {
  const { error } = await supabase.from("students").delete().eq("id", id);

  if (error) return mal("Error al eliminar catecúmeno: " + error.message);

  return bien(id);
};

/**
 * La ruta de la foto de un alumno, o `null` para quitarla. Subir el fichero al
 * Storage y borrarlo es de quien tenga el fichero; esto solo guarda la ruta.
 */
export const guardarFotoDeAlumno = async (
  id: string,
  ruta: string | null
): Promise<Resultado<string | null>> => {
  const { error } = await supabase
    .from("students")
    .update({ photo_path: ruta })
    .eq("id", id);

  if (error) {
    return mal(
      ruta === null
        ? "Foto borrada del Storage, pero no se pudo actualizar el alumno: " +
            error.message
        : "Imagen subida, pero no se pudo guardar en alumno: " + error.message
    );
  }

  return bien(ruta);
};

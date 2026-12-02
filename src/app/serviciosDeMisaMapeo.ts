/**
 * El mapeo de los servicios de misa: la tabla `mass_services`.
 *
 * Esto no importa nada, y por eso se puede probar. Las escrituras están en
 * `serviciosDeMisa.ts`.
 *
 * ## Qué son B, L y P
 *
 * - **B**: Bandejas
 * - **L**: Lecturas
 * - **P**: Peticiones
 *
 * La tabla guarda la letra y **la pantalla pinta la letra**, que es lo que se
 * quiere. Hasta el 2 de diciembre de 2026 los nombres enteros no estaban
 * escritos en ningún sitio del repo -- la tabla guardaba la letra, la pantalla
 * pintaba la letra, y no había más --, y eso dejaba el código ilegible para
 * cualquiera que no supiera ya la respuesta.
 *
 * Ese día se escribieron aquí, con la nota de que no había un `NOMBRES`
 * exportado porque nadie lo usaría, y que saldría de aquí el día que hiciera
 * falta decir el nombre. Es este: el `title` de los tres botones decía «Marcar
 * B», que es la app enseñando algo que no es ni la inicial que se pinta ni el
 * nombre. Los botones siguen pintando la letra; lo que cambia es lo que se lee
 * al pasar por encima.
 *
 * ## Una fila es "lo ha hecho", sin fecha
 *
 * `mass_services` no guarda cuándo: una fila `(alumno, tipo)` significa que
 * ese alumno ha hecho ese servicio, y se quita borrando la fila. Las filas
 * solo desaparecen cuando el alumno **se gradúa**
 * (`promote_academic_year.sql`), no al cambiar de curso, así que un servicio
 * marcado en octubre sigue marcado en junio y el curso siguiente también.
 *
 * Eso contradecía los nombres que tenía: en la ficha del alumno el estado se
 * llamaba `servicesToday` y la carga `loadStudentServicesToday`, y había dos
 * `const today = getTodayStr()` que no se usaban para nada -- ni se filtraba
 * por fecha ni se escribía ninguna. Los nombres decían "hoy" y la tabla no
 * sabe qué día es.
 */

/** Los tres que hay. El orden es el que se pinta. */
export type TipoDeServicio = "B" | "L" | "P";

export const TIPOS: readonly TipoDeServicio[] = ["B", "L", "P"];

/**
 * El nombre entero de cada uno.
 *
 * No se pinta en ningún sitio: lo usan los `title` de los botones, que es
 * donde alguien puede necesitar saber qué es una B.
 */
export const NOMBRES: Record<TipoDeServicio, string> = {
  B: "Bandejas",
  L: "Lecturas",
  P: "Peticiones",
};

export const COLUMNAS = "student_id, service_type";

export interface FilaDeServicio {
  student_id?: unknown;
  service_type?: unknown;
}

/** Lo que tiene cada alumno. */
export type ServiciosPorAlumno = Map<string, Set<TipoDeServicio>>;

/**
 * Filas -> quién tiene qué.
 *
 * `idsDeAlumnos` son los que se preguntaron, y sirven para que un alumno sin
 * ninguna fila salga con un conjunto vacío en vez de no salir. Lo hacía la
 * rejilla del grupo y no lo hacía la ficha; da igual para `has`, pero así las
 * dos pantallas ven lo mismo.
 */
export const serviciosPorAlumno = (
  filas: readonly FilaDeServicio[],
  idsDeAlumnos: readonly string[]
): ServiciosPorAlumno => {
  const mapa: ServiciosPorAlumno = new Map();

  for (const id of idsDeAlumnos) mapa.set(id, new Set<TipoDeServicio>());

  for (const fila of filas) {
    const id = String(fila.student_id ?? "");
    const tipo = fila.service_type as TipoDeServicio;

    if (!id) continue;

    const conjunto = mapa.get(id) ?? new Set<TipoDeServicio>();

    conjunto.add(tipo);
    mapa.set(id, conjunto);
  }

  return mapa;
};

/** Lo que tiene un alumno; vacío si no tiene nada o no se preguntó por él. */
export const serviciosDe = (
  mapa: ServiciosPorAlumno,
  alumnoId: string
): Set<TipoDeServicio> => mapa.get(alumnoId) ?? new Set<TipoDeServicio>();

/**
 * El conjunto que queda al alternar un tipo. No toca el que recibe.
 *
 * Es lo que las dos pantallas pintan antes de guardar, y lo que devuelven si
 * la escritura falla. Era la misma función copiada en las dos, como
 * `diasTrasAlternar` en los calendarios.
 */
export const conjuntoTrasAlternar = (
  actual: ReadonlySet<TipoDeServicio>,
  tipo: TipoDeServicio
): Set<TipoDeServicio> => {
  const siguiente = new Set(actual);

  if (siguiente.has(tipo)) siguiente.delete(tipo);
  else siguiente.add(tipo);

  return siguiente;
};

/** La fila que se inserta para dar un servicio por hecho. */
export const filaDeServicio = (
  alumnoId: string,
  tipo: TipoDeServicio
): { student_id: string; service_type: TipoDeServicio } => ({
  student_id: alumnoId,
  service_type: tipo,
});

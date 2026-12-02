/**
 * La promoción de curso: el registro de que ya se hizo, y lo que devuelve.
 *
 * Este fichero no importa nada que hable con Supabase, y por eso se prueba.
 * `promocion.ts`, que es el dueño de la tabla, sí.
 *
 * ## Qué es una promoción de curso
 *
 * Subir todos los grupos un nivel y dar de baja a los que terminan. Lo hace
 * `promote_academic_year()` **entera dentro de una transacción**, y deja una
 * fila en `academic_year_promotions` con el año del curso de destino, que es
 * único: 2026 para el CURSO 26-27. Esa fila es lo que impide repetirla.
 *
 * Antes no había tabla: se miraba si quedaba algún grupo «1º
 * PRECONFIRMACIÓN», y esa heurística se rearmaba sola. En cuanto se daba de
 * alta el grupo de entrada del curso nuevo, la condición volvía a cumplirse y
 * el botón dejaba promocionar otra vez, borrando la promoción recién hecha.
 *
 * ## Lo que el cliente puede y no puede hacer con ella
 *
 * **Leerla y nada más.** `academic_year_promotions` tiene una sola política,
 * de SELECT, y no tiene ninguna de escritura: la fila la inserta la función
 * con la clave de servicio. La RPC, además, tiene revocado el permiso a
 * `anon` y a `authenticated`, así que desde el navegador no se puede llamar
 * ni queriendo.
 *
 * ## Las dos cosas que NO decide este fichero
 *
 * - **Cuándo se puede promocionar.** Solo en agosto, septiembre u octubre, y
 *   solo el coordinador global. Las dos las comprueba quien las aplica: la
 *   función de Postgres lanza una excepción fuera de plazo, y la edge function
 *   responde 403 a quien no es el coordinador global. `GroupManager` las
 *   repite para apagar el botón, que es otra cosa. Es el ADR-0001.
 * - **Qué se borra.** Está en el `.sql`, de hijos a padres y en este orden a
 *   propósito.
 */

import type { DetalleDelError } from "./erroresDeFuncion";

/**
 * Las tres claves del jsonb que devuelve la RPC, y el nombre con el que se
 * leen aquí.
 *
 * Esto parece de adorno y no lo es: el mismo recuento viaja con **dos juegos
 * de nombres distintos**. Lo que se guarda en `academic_year_promotions.summary`
 * son `alumnos_baja`, `grupos_eliminados` y `grupos_renombrados`; lo que la
 * función devuelve a quien la llama --que es lo que se lee aquí-- son
 * `alumnos_dados_de_baja`, `grupos_eliminados` y `grupos_renombrados`.
 * Equivocar una no da error: da un contador a cero.
 */
export const CLAVES = {
  alumnosDadosDeBaja: "alumnos_dados_de_baja",
  gruposEliminados: "grupos_eliminados",
  gruposRenombrados: "grupos_renombrados",
} as const;

/** Lo que se cuenta al usuario cuando la promoción ha salido bien. */
export interface ResumenDePromocion {
  alumnosDadosDeBaja: number;
  gruposEliminados: number;
  gruposRenombrados: number;
}

const cuenta = (de: unknown, clave: string): number => {
  const valor = (de as Record<string, unknown> | null)?.[clave];

  return typeof valor === "number" ? valor : 0;
};

/**
 * Los tres recuentos de lo que ha devuelto la función.
 *
 * Lo que falte cuenta cero, que es lo que hacían los tres `?? 0` de la
 * pantalla. La función devuelve bastante más --los ids de los alumnos dados de
 * baja, el desglose por tabla, las fotos borradas--, y de eso no se enseña
 * nada: el aviso dice tres números.
 */
export const resumenDeLaPromocion = (data: unknown): ResumenDePromocion => ({
  alumnosDadosDeBaja: cuenta(data, CLAVES.alumnosDadosDeBaja),
  gruposEliminados: cuenta(data, CLAVES.gruposEliminados),
  gruposRenombrados: cuenta(data, CLAVES.gruposRenombrados),
});

/** La fecha en que se promocionó el curso que se pregunta, o `null`. */
export const fechaDeLaPromocion = (data: unknown): string | null => {
  const valor = (data as { promoted_at?: unknown } | null)?.promoted_at;

  return typeof valor === "string" && valor ? valor : null;
};

/**
 * El año del curso al que se promocionaría ahora.
 *
 * En los tres meses en que se puede promocionar --agosto, septiembre y
 * octubre-- el curso de destino es siempre el que empieza este mismo año
 * natural: en agosto de 2026 se promociona al CURSO 26-27. Es lo mismo que
 * calcula `promote_academic_year()`.
 *
 * La función lo hace en hora de Madrid y esto con la del navegador. Solo se
 * separarían en las primeras o últimas horas del 31 de diciembre, y en esa
 * fecha no se puede promocionar: fuera de plazo, lo diga quien lo diga.
 */
export const anioDelCursoDestino = (ahora: Date = new Date()): number =>
  ahora.getFullYear();

/**
 * Por qué no se ha promocionado el curso, para enseñárselo al usuario.
 *
 * Lo que había era `throw new Error(error.message)`, y el `message` de un
 * `invoke` que falla es siempre "Edge Function returned a non-2xx status
 * code": el diálogo enseñaba eso. El motivo de verdad --"Solo el coordinador
 * global puede promocionar el curso", "Fuera de plazo: la promoción solo puede
 * hacerse en agosto, septiembre u octubre"-- venía en el cuerpo de la
 * respuesta y no lo leía nadie.
 *
 * Si no hay cuerpo que leer, se queda la frase que había.
 */
export const motivoDeLaPromocion = (detalle: DetalleDelError): string =>
  detalle.razon || detalle.texto || "Error al promocionar el curso.";

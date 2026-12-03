/**
 * Las fotos: el bucket `media`.
 *
 * Este módulo es el **único** del cliente que toca el Storage. Es el ADR-0002
 * aplicado al otro eje: no es una tabla, es un bucket, pero el criterio es el
 * mismo --un sitio que lo toca, y devuelve `Resultado`-- y el agujero era
 * mayor, porque de las tablas ya se encargaba `duenosDeTablas.test.ts` y del
 * bucket no se encargaba nadie.
 *
 * Lo que había eran tres subidas y cuatro borrados copiados:
 *
 * - subir: `App.tsx` (monitor), `CatechistManager` (catequista) y
 *   `StudentList` (alumno), iguales salvo la ruta, la redacción del error y la
 *   vista previa.
 * - borrar: `deleteStorageFolder`, palabra por palabra en `CatechistManager` y
 *   en `StudentList`, y `deleteStudentFolder` en la edge function de la
 *   promoción.
 *
 * Las rutas y el borrado están en `supabase/functions/_shared/fotos.ts`,
 * porque los necesitan los dos runtimes; ahí se cuenta por qué no se tocan los
 * nombres y qué fallo tenían las cuatro copias. Lo que es solo del navegador
 * --si el fichero vale, y las frases-- está en `fotosMapeo.ts`.
 *
 * ## Quién puede tocar una foto
 *
 * Quien puede tocar la ficha: se ve la foto de quien se puede ver la ficha y
 * se cambia la de quien se puede cambiar. Esa regla **no está aquí**, está en
 * las políticas del bucket, que es donde se aplica, y se escribieron en
 * `supabase/sql/media_photo_policies.sql`. Es el ADR-0001.
 *
 * Hasta ese fichero no estaba escrita en ninguna parte. Las cuatro políticas
 * del bucket --SELECT, INSERT, UPDATE y DELETE-- decían solo
 * `bucket_id = 'media'` para `authenticated`, sin mirar la ruta ni el papel,
 * así que un catequista podía, saltándose la pantalla, leer o borrar la foto
 * de cualquier alumno. Era la segunda excepción explícita al ADR-0001, como
 * la de quién puede borrar una incidencia.
 *
 * **Es un `.sql` del repo, no un despliegue.** Juntar este código no cambió
 * nada de eso: lo cambió el fichero, al ejecutarlo en Supabase. Y como es un
 * paso a mano, quien levante el proyecto desde cero tiene que acordarse,
 * porque sin él el bucket vuelve a estar abierto de par en par.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado`.
 * - mirar si hay conexión: la puerta sigue en las pantallas.
 * - guardar la ruta en la tabla. `photo_path` es de `censo.ts`, `equipo.ts` y
 *   `monitores.ts`, cada uno de su tabla, y así se queda: lo que sale de aquí
 *   es la ruta, y quien sube la foto se la da a su dueño. Ver docs/adr/0002.
 * - borrar la foto vieja cuando la nueva tiene otra extensión. La subida es un
 *   `upsert` sobre una ruta concreta, así que `avatar.jpg` y `avatar.png`
 *   conviven y la tabla apunta a la última: cada cambio de formato deja un
 *   fichero muerto. No se arregla aquí a propósito, porque el arreglo es
 *   vaciar la carpeta antes de subir y eso convierte una subida en una
 *   operación destructiva.
 */

import { supabase } from "../lib/supabaseClient";
import { bien, mal, type Resultado } from "./resultado";
import {
  BUCKET,
  borrarCarpetaDeFotos,
  carpetaDeFotos,
  rutaDeSubida,
} from "../domain/fotos";
import type { Retratado } from "../domain/fotos";
import {
  motivoDelBorrado,
  motivoDeLaSubida,
  problemaDelFichero,
} from "./fotosMapeo";

export type { Retratado } from "../domain/fotos";

/** El bucket, para quien tenga que nombrarlo. Solo se abre aquí. */
const almacen = () => supabase.storage.from(BUCKET);


// ---------------------------------------------------------------------------
// Subir
// ---------------------------------------------------------------------------

/**
 * Sube la foto de alguien y devuelve la ruta con la que ha quedado guardada.
 *
 * Esa ruta es lo que hay que guardar en `photo_path`, y lo guarda el dueño de
 * la tabla: aquí no se escribe ninguna.
 *
 * Comprueba el fichero antes de subirlo, que es lo que hacían las tres
 * pantallas cada una por su lado. Si no vale, no se sube nada y el motivo es
 * el que se le enseñaba al usuario.
 *
 * Es un `upsert`: subir otra vez con la misma extensión reemplaza el fichero y
 * la ruta no cambia, así que la tabla no hace falta tocarla. Con otra
 * extensión la ruta sí cambia (ver la cabecera).
 */
export const subirFoto = async (
  de: Retratado,
  id: string,
  fichero: File
): Promise<Resultado<string>> => {
  const problema = problemaDelFichero(fichero);

  if (problema) return mal(problema);

  const ruta = rutaDeSubida(de, id, fichero.name);

  const { error } = await almacen().upload(ruta, fichero, {
    upsert: true,
    contentType: fichero.type,
  });

  if (error) return mal(motivoDeLaSubida(error.message));

  return bien(ruta);
};


// ---------------------------------------------------------------------------
// Borrar
// ---------------------------------------------------------------------------

/**
 * Borra todas las fotos de alguien y devuelve cuántas eran.
 *
 * Borra la carpeta entera, no la ruta que diga la tabla: es lo que hacían los
 * dos componentes, y es lo que limpia también el huérfano que deja un cambio
 * de extensión.
 *
 * El `console.error` estaba en los dos `catch` y se queda: el mensaje que ve
 * el usuario no siempre dice gran cosa, y el del Storage sí.
 */
export const borrarFotos = async (
  de: Retratado,
  id: string
): Promise<Resultado<number>> => {
  try {
    const borradas = await borrarCarpetaDeFotos(
      almacen(),
      carpetaDeFotos(de, id)
    );

    return bien(borradas);
  } catch (e) {
    console.error(e);

    return mal(motivoDelBorrado(e));
  }
};


// ---------------------------------------------------------------------------
// Mirar
// ---------------------------------------------------------------------------

/**
 * La URL firmada de una foto, válida una hora.
 *
 * Era `signMediaUrl`, en `src/lib/media.ts`, que existía porque la firma la
 * necesitaban los módulos de lectura y los de escritura y no había dónde
 * ponerla. Ya lo hay.
 *
 * Devuelve "" si no hay ruta o si la firma falla, igual que antes: una foto
 * que no carga no es motivo para romper la pantalla, y por eso esto no
 * devuelve `Resultado`.
 */
export const urlDeFoto = async (ruta?: string | null): Promise<string> => {
  if (!ruta) return "";

  const { data, error } = await almacen().createSignedUrl(ruta, 60 * 60);

  if (error || !data?.signedUrl) return "";

  return data.signedUrl;
};

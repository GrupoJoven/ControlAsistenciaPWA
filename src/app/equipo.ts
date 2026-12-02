/**
 * El equipo: la tabla `profiles`.
 *
 * Este módulo es el **único** del cliente que la toca, y el único que invoca
 * las tres edge functions que la escriben con la clave de servicio
 * (`create-catechist`, `delete-user`, `reset-password`). Antes eran nueve
 * consultas repartidas entre `App.tsx`, `CatechistManager.tsx` y
 * `loaders.loadProfiles`, con el mapeo de la fila copiado tres veces.
 *
 * El mapeo está en `equipoMapeo.ts`, que no importa nada y por eso se prueba;
 * ahí se cuenta en qué no coincidían las tres copias.
 *
 * ## Lo que se puede y lo que no
 *
 * Al cliente solo le dejan **leer y actualizar**. No hay política de INSERT ni
 * de DELETE en `profiles`, así que las dos puntas de la vida de un perfil
 * pasan por fuera:
 *
 * - **nace** con `handle_new_user`, un trigger de `auth.users`, cuando
 *   `create-catechist` crea el usuario con la Admin API;
 * - **muere** en `delete-user`, que antes limpia `group_catechist`,
 *   `catechist_attendance` y la foto del Storage, y después borra el usuario
 *   de `auth.users`.
 *
 * ## Las reglas que NO están aquí
 *
 * Quién puede crear, borrar o editar a quién vive en SQL y se evalúa con el
 * token de quien llama: `can_manage_profile()` (el global a cualquiera; un
 * coordinador de etapa solo a catequistas de su etapa), y el papel y la etapa
 * los reserva al global el trigger `trg_guard_profile_role_stage`, porque la
 * RLS no distingue columnas. Las tres edge functions la preguntan antes de
 * tocar nada. Es el ADR-0001: la regla va donde se hace cumplir.
 *
 * Por eso este módulo **no la repite**. Manda la petición y cuenta el error,
 * que es la respuesta de la base de datos y no una copia de su criterio. En
 * particular, lo que se le pide a `create-catechist` sobre el papel y la etapa
 * es una petición: a un coordinador de etapa le crea un catequista de SU
 * etapa pida lo que pida.
 *
 * Las dos definiciones viven en `supabase/sql/stages.sql`, que **está
 * ejecutado** (comprobado contra la base de datos el 2 de diciembre de 2026).
 * El que está viejo es el volcado de seguridad del repo
 * (`supabase/dump/db_dump.json`): se exportó antes de ejecutar ese fichero, así
 * que no tiene ni la función ni el trigger y sigue mostrando las políticas
 * anteriores. **No te fíes de él para `profiles`**; la fuente es `stages.sql`.
 *
 * ## Qué NO hace
 *
 * - avisar al usuario: devuelve `Resultado`.
 * - mirar si hay conexión: la puerta está en App.
 * - subir o borrar el fichero de la foto: eso es del Storage y lo hace quien
 *   tiene el fichero. Aquí solo se guarda la ruta, como en el censo y en los
 *   monitores.
 */

import { supabase } from "../lib/supabaseClient";
import { signMediaUrl } from "../lib/media";
import { getOfflineData } from "../utils/offlineStorage";
import type { Stage } from "../utils/stages";
import type { User, UserRole } from "../../types";
import { bien, mal, type Resultado } from "./resultado";
import {
  COLUMNAS,
  COLUMNAS_DE_BUSQUEDA,
  cambiosDePerfil,
  cuerpoDeAlta,
  detalleDelError,
  filaAPerfil,
  mensajeDeError,
  rutaDeFoto,
} from "./equipoMapeo";
import type { DatosDeAlta, FilaDePerfil } from "./equipoMapeo";

export {
  enMayusculas,
  filaAPerfil,
  perfilParaMonitor,
} from "./equipoMapeo";
export type {
  DatosDeAlta,
  FilaDePerfil,
  PerfilParaMonitor,
} from "./equipoMapeo";


/** La fila con su foto ya firmada. */
const conFoto = async (fila: FilaDePerfil, correo?: string | null): Promise<User> => ({
  ...filaAPerfil(fila, correo),
  photo: await signMediaUrl(rutaDeFoto(fila)),
});


// ---------------------------------------------------------------------------
// Leer
// ---------------------------------------------------------------------------

/**
 * El perfil de quien acaba de entrar. `correo` es el de la sesión de auth, que
 * gana al de la fila: es el correo con el que se entra.
 *
 * Lo pedían el arranque y el login, cada uno con su mapeo. Los dos fallos se
 * tratan distinto y por eso esto devuelve `Resultado` en vez de decidir: el
 * arranque cae a la caché offline, el login avisa y se queda fuera.
 */
export const leerPerfil = async (
  id: string,
  correo?: string | null
): Promise<Resultado<User>> => {
  const { data, error } = await supabase
    .from("profiles")
    .select(COLUMNAS)
    .eq("id", id)
    .single();

  if (error) return mal(error.message);
  if (!data) return mal("Perfil no encontrado");

  return bien(await conFoto(data as FilaDePerfil, correo));
};

/**
 * El equipo entero, por nombre. Era `loaders.loadProfiles`.
 *
 * Si Supabase no contesta se devuelve lo que haya en la caché offline, como
 * hacía: la lista del equipo no es motivo para dejar la app sin arrancar.
 *
 * **Lee la caché pero no la escribe**, y eso es a propósito: lo que se guarda
 * no es lo que se lee aquí, sino la lista ya cruzada con el historial de
 * asistencia, que arma `loadBaseData`. Era así antes y sigue siendo así.
 */
export const leerEquipo = async (): Promise<User[]> => {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select(COLUMNAS)
      .order("name", { ascending: true });

    if (error) throw error;

    return await Promise.all(
      (data ?? []).map((fila) => conFoto(fila as FilaDePerfil))
    );
  } catch (error) {
    console.warn(
      "No se pudieron cargar profiles desde Supabase, intentando offline",
      error
    );

    const guardado = await getOfflineData<User[]>("users");

    return guardado?.data ?? [];
  }
};

/**
 * El perfil que ya tiene ese correo, si lo hay. Solo hace falta al dar acceso
 * a un monitor, para no enganchar su ficha con otra persona; qué hacer con lo
 * que salga lo decide `perfilParaMonitor`, que es puro.
 *
 * **No pases esto por `escribir`.** Su valor bueno puede ser `null` -- que es
 * el caso normal, que ese correo esté libre -- y `escribir` devuelve `null`
 * cuando algo falla, así que los dos se confundirían. Hay que mirar el
 * `Resultado`.
 */
export const buscarPerfilPorCorreo = async (
  correo: string
): Promise<Resultado<FilaDePerfil | null>> => {
  const { data, error } = await supabase
    .from("profiles")
    .select(COLUMNAS_DE_BUSQUEDA)
    .eq("email", correo)
    .limit(1);

  if (error) {
    return mal("Error comprobando si el correo ya está en uso: " + error.message);
  }

  return bien((data?.[0] as FilaDePerfil | undefined) ?? null);
};


// ---------------------------------------------------------------------------
// Escribir en la fila
// ---------------------------------------------------------------------------

/**
 * Editar un perfil: el nombre y la fecha de nacimiento.
 *
 * El `select` de vuelta puede volver vacío sin que haya fallado nada, porque
 * la RLS de lectura y la de escritura no son la misma política: se puede tener
 * permiso para actualizar la fila y no para leerla después. Por eso devuelve
 * lo que se ha pedido escribir y no lo que diga la respuesta, y por eso quien
 * llama sigue recargando.
 *
 * El nombre lo acabará poniendo en mayúsculas un trigger; `enMayusculas` dice
 * cómo va a quedar sin volver a leer la fila.
 */
export const actualizarPerfil = async (
  user: Pick<User, "id" | "name" | "birthDate">
): Promise<Resultado<{ id: string; name: string }>> => {
  const { error } = await supabase
    .from("profiles")
    .update(cambiosDePerfil(user))
    .eq("id", user.id)
    .select("id");

  if (error) return mal("Error actualizando perfil: " + error.message);

  return bien({ id: user.id, name: user.name });
};

/**
 * Nombrar o quitar al coordinador de una etapa. Solo lo puede hacer el
 * coordinador general, y de eso se encarga la base de datos (ver la cabecera).
 *
 * Los filtros son la parte que no se puede mover: evitan tocar a un
 * coordinador general (`stage.not.is.null` al nombrar) o a alguien que ya no
 * coordina esa etapa si la lista que ve el navegador estaba desactualizada.
 * Cuando no cuadran, la consulta no falla: **no devuelve filas**, y eso es lo
 * que hay que distinguir de un error.
 *
 * Al quitar a un coordinador se le deja la etapa, para que la siga viendo como
 * catequista.
 */
export const fijarCoordinadorDeEtapa = async (
  userId: string,
  stage: Stage,
  nombrar: boolean
): Promise<Resultado<{ id: string; role: UserRole; stage: Stage | null }>> => {
  const consulta = nombrar
    ? supabase
        .from("profiles")
        .update({ role: "coordinator", stage })
        .eq("id", userId)
        .or("role.eq.catechist,stage.not.is.null")
    : supabase
        .from("profiles")
        .update({ role: "catechist" })
        .eq("id", userId)
        .eq("role", "coordinator")
        .eq("stage", stage);

  const { data, error } = await consulta.select("id, role, stage");

  if (error) return mal("Error cambiando el coordinador: " + error.message);

  if (!data?.length) {
    return mal(
      "No se ha podido cambiar: puede que ese perfil ya haya cambiado. Recarga la app y vuelve a intentarlo."
    );
  }

  const fila = data[0] as { id: string; role: unknown; stage: unknown };

  return bien({
    id: fila.id,
    // La columna solo guarda 'catechist' o 'coordinator'; el que lo sabe es
    // este módulo, así que es aquí donde se dice y no en quien llama.
    role: fila.role as UserRole,
    stage: (fila.stage as Stage | null) ?? null,
  });
};

/**
 * La ruta de la foto de un catequista, o `null` para quitarla. Subir el
 * fichero al Storage y borrarlo es de quien tenga el fichero; esto solo guarda
 * la ruta, igual que `guardarFotoDeMonitor` y `guardarFotoDeAlumno`.
 */
export const guardarFotoDeCatequista = async (
  profileId: string,
  ruta: string | null
): Promise<Resultado<string | null>> => {
  const { error } = await supabase
    .from("profiles")
    .update({ photo_path: ruta })
    .eq("id", profileId);

  if (error) {
    return mal(
      ruta
        ? "Imagen subida, pero no se pudo guardar en perfil: " + error.message
        : "Foto borrada del Storage, pero no se pudo actualizar el perfil: " +
            error.message
    );
  }

  return bien(ruta);
};


// ---------------------------------------------------------------------------
// Escribir a través de las edge functions
// ---------------------------------------------------------------------------

/**
 * El aviso cuando una edge function falla.
 *
 * `functions.invoke` no da el motivo: su `message` es siempre "non-2xx status
 * code", y el motivo de verdad está en el cuerpo de la respuesta. Los tres
 * sitios que llamaban a `create-catechist` lo leían cada uno a su manera, y
 * los de `delete-user` y `reset-password` no lo leían: enseñaban "non-2xx
 * status code", que no dice nada. Ahora las cinco llamadas enseñan la razón
 * que da la función -- "Prohibido: solo coordinator", "No puedes eliminar tu
 * propio usuario" -- y solo caen en el mensaje genérico si no hay cuerpo que
 * leer.
 */
const avisoDeFuncion = async (prefijo: string, error: unknown): Promise<string> => {
  const detalle = await detalleDelError(error);

  if (detalle.razon || detalle.texto || detalle.fallo) {
    return mensajeDeError(prefijo, detalle);
  }

  const generico = (error as { message?: unknown } | null)?.message;

  return `${prefijo}: ${typeof generico === "string" ? generico : "unknown"}`;
};

/**
 * Lo que devuelve `create-catechist` cuando sale bien: el id del usuario
 * nuevo, y un aviso si el usuario se creó pero algo de después no cuajó (los
 * grupos, o la fila de `profiles`). El aviso **no** es un error: el usuario
 * existe.
 *
 * `userId` puede venir vacío, y entonces no hay a quién vincular ni a quién
 * añadir al estado local. Cada sitio lo cuenta a su manera porque lo que hay
 * que hacer después es distinto.
 */
export interface Alta {
  userId: string | null;
  aviso: string | null;
}

/**
 * Alta de un usuario del equipo, a través de `create-catechist`.
 *
 * `queSeIntenta` es el principio del aviso si falla, porque los tres sitios
 * que llamaban decían una cosa distinta ("Error creando catequista", "Error al
 * crear el coordinador", "Error creando el usuario del monitor") y eso es de
 * quien llama. Lo que ya no es de quien llama es sacarle el motivo a la
 * respuesta: eso es `detalleDelError`, una vez y bien.
 */
export const crearUsuarioDelEquipo = async (
  queSeIntenta: string,
  datos: DatosDeAlta
): Promise<Resultado<Alta>> => {
  const res = await supabase.functions.invoke("create-catechist", {
    body: cuerpoDeAlta(datos),
  });

  if (res.error) return mal(await avisoDeFuncion(queSeIntenta, res.error));

  const cuerpo = res.data as { userId?: unknown; id?: unknown; warn?: unknown } | null;
  const userId = cuerpo?.userId ?? cuerpo?.id;

  return bien({
    userId: typeof userId === "string" && userId ? userId : null,
    aviso: typeof cuerpo?.warn === "string" && cuerpo.warn ? cuerpo.warn : null,
  });
};

/**
 * Baja de un usuario del equipo, a través de `delete-user`. La función se
 * niega a borrarte a ti mismo y a borrar a quien no sea un catequista de tu
 * etapa, y además limpia sus vínculos, su asistencia y su foto antes de
 * borrarlo de `auth.users`.
 */
export const borrarUsuarioDelEquipo = async (
  id: string
): Promise<Resultado<string>> => {
  const { error } = await supabase.functions.invoke("delete-user", {
    body: { userId: id },
  });

  if (error) return mal(await avisoDeFuncion("Error eliminando catequista", error));

  return bien(id);
};

/**
 * Contraseña nueva para un usuario, a través de `reset-password`. La función
 * exige ocho caracteres y comprueba que puedas gestionar ese perfil; aquí no
 * se repite ninguna de las dos cosas.
 */
export const cambiarContrasena = async (
  userId: string,
  contrasena: string
): Promise<Resultado<string>> => {
  const { error } = await supabase.functions.invoke("reset-password", {
    body: { userId, newPassword: contrasena },
  });

  if (error) return mal(await avisoDeFuncion("Error reseteando contraseña", error));

  return bien(userId);
};

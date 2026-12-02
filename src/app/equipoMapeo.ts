/**
 * El mapeo del equipo: la fila de `profiles` y los cuerpos que se le mandan.
 *
 * Esto no importa nada, y por eso se puede probar. `src/lib/supabaseClient.ts`
 * revienta al importarse si falta `VITE_SUPABASE_URL`, así que un fichero que
 * lo importe (aunque sea de refilón) no carga en una prueba. Las escrituras
 * están en `equipo.ts`; aquí está lo que se puede comprobar sin base de datos.
 *
 * ## Por qué estaba tres veces
 *
 * El mapeo fila -> `User` vivía en tres sitios: el arranque (`App.tsx`), el
 * login (`App.tsx`) y la lista del equipo (`loaders.loadProfiles`). Y las tres
 * copias NO coincidían:
 *
 * - **el correo**: el arranque y el login pedían la fila SIN la columna
 *   `email` y lo sacaban de la sesión de auth; la lista lo pedía en el
 *   `select`. Gana la sesión cuando la hay (`correo` es el parámetro): es el
 *   correo con el que entras, que es lo que la app muestra. Si no hay sesión
 *   -- la lista del equipo -- se usa el de la fila.
 * - **`attendanceHistory`**: la lista ponía `[]`, los otros dos no lo ponían.
 *   Ahora es `[]` siempre, como en `censoMapeo` y `monitoresMapeo`. Nadie lee
 *   el historial del usuario actual, así que no se nota.
 * - **`birth_date`**: la lista hacía `.slice(0, 10)` y los otros dos no. Es un
 *   no-op en una columna `date`, que ya llega como "YYYY-MM-DD", pero se deja
 *   porque es lo que hacen los otros dos mapeos.
 *
 * ## El nombre lo pone en mayúsculas la base de datos
 *
 * `trg_profiles_uppercase` (BEFORE INSERT OR UPDATE, `force_uppercase_column`)
 * garantiza que `profiles.name` está siempre en mayúsculas. `enMayusculas` es
 * la copia del cliente, y existe por lo mismo que `toMonitorName`: para que el
 * estado local coincida con la fila sin volver a leerla. La regla de verdad es
 * la de la base de datos; esta solo la acompaña.
 *
 * ## Lo que el cliente puede hacerle a `profiles`
 *
 * **Solo leer y actualizar.** No hay política de INSERT ni de DELETE, así que
 * no es que no se haga: es que no se puede.
 *
 * - la fila nace con `handle_new_user`, un trigger de `auth.users`;
 * - se borra en la edge function `delete-user`, con la clave de servicio.
 *
 * Por eso aquí no hay `filaDeAlta` como en los otros módulos: el alta es
 * `cuerpoDeAlta`, que es el cuerpo de una petición a `create-catechist`, no
 * una fila.
 */

import type { Stage } from "../utils/stages";
import type { User, UserRole } from "../../types";


// ---------------------------------------------------------------------------
// La fila
// ---------------------------------------------------------------------------

/**
 * Las columnas que se leen. Una sola lista para las tres lecturas; el arranque
 * y el login pedían una columna menos (`email`) y ahora piden esta.
 */
export const COLUMNAS = "id, name, email, role, stage, birth_date, photo_path";

/** Lo justo para comprobar si un correo ya está en uso. */
export const COLUMNAS_DE_BUSQUEDA = "id, name, role, stage";

export interface FilaDePerfil {
  id: string;
  name?: string | null;
  email?: string | null;
  role?: unknown;
  stage?: unknown;
  birth_date?: unknown;
  photo_path?: string | null;
}

/**
 * La ruta de la foto, tal cual. Firmarla es de `equipo.ts`, porque
 * `signMediaUrl` habla con el Storage y aquí no se habla con nadie.
 */
export const rutaDeFoto = (fila: FilaDePerfil): string | null =>
  fila.photo_path ?? null;

/**
 * Fila -> `User`. `photo` sale vacío y lo rellena quien firme la ruta, igual
 * que en `filaAMonitor`; `signMediaUrl` devuelve "" cuando no hay ruta, así
 * que un perfil sin foto acaba igual por los dos caminos.
 *
 * `correo` gana al de la fila cuando se pasa: ver la cabecera.
 */
export const filaAPerfil = (
  fila: FilaDePerfil,
  correo?: string | null
): User => ({
  id: fila.id,
  name: fila.name ?? "",
  email: correo ?? fila.email ?? "",
  role: fila.role as UserRole,
  stage: (fila.stage as Stage | null) ?? null,
  birthDate: fila.birth_date ? String(fila.birth_date).slice(0, 10) : "",
  photo: "",
  attendanceHistory: [],
});

/**
 * El nombre como lo va a dejar la base de datos. Ver la cabecera: lo pone en
 * mayúsculas un trigger, y esto es para que el estado local lo sepa sin
 * volver a leer la fila.
 */
export const enMayusculas = (nombre: string): string => nombre.toUpperCase();


// ---------------------------------------------------------------------------
// Lo que se escribe en la fila
// ---------------------------------------------------------------------------

/**
 * Lo que cambia al editar un perfil: el nombre y la fecha de nacimiento, y
 * nada más. El papel y la etapa NO se escriben aquí: son de
 * `fijarCoordinadorDeEtapa`, y la base de datos los reserva al coordinador
 * global (ver `equipo.ts`).
 */
export const cambiosDePerfil = (
  user: Pick<User, "name" | "birthDate">
): { name: string; birth_date: string | null } => ({
  name: user.name,
  birth_date: user.birthDate?.slice(0, 10) || null,
});


// ---------------------------------------------------------------------------
// El cuerpo de `create-catechist`
// ---------------------------------------------------------------------------

export interface DatosDeAlta {
  email: string;
  password: string;
  name: string;
  birthDate?: string | null;
  groupIds?: readonly string[];
  /** Solo lo pide el alta de un coordinador, y solo se lo concede el global. */
  role?: "coordinator";
  stage?: Stage | null;
}

/**
 * El cuerpo de una petición a `create-catechist`. Lo armaban tres sitios:
 * `addUser`, `promoteMonitorToUser` y `createStageCoordinator`, cada uno a
 * mano y con una diferencia: el primero hacía `?? null` con la fecha y los
 * otros dos `|| null`. Con `""` no darían lo mismo, pero `""` no llega -- el
 * formulario manda `birthDate || undefined` --, así que gana `|| null`, que es
 * el que no puede colar una cadena vacía en una columna `date`.
 *
 * `role` y `stage` van siempre, y cuando no se piden valen `undefined`, que
 * `JSON.stringify` quita: en el cable sale exactamente lo que salía.
 *
 * **Lo que pide no es lo que pasa.** La función decide el papel y la etapa
 * leyendo el perfil de quien llama, y a un coordinador de etapa le crea un
 * catequista de SU etapa pida lo que pida. Esto manda la petición; la regla la
 * aplica ella (ADR-0001).
 */
export const cuerpoDeAlta = (datos: DatosDeAlta) => ({
  email: datos.email,
  password: datos.password,
  name: datos.name,
  birth_date: datos.birthDate || null,
  group_ids: datos.groupIds ? [...datos.groupIds] : [],
  role: datos.role,
  stage: datos.stage ?? undefined,
});


// ---------------------------------------------------------------------------
// El error de una edge function
// ---------------------------------------------------------------------------

/**
 * Lo que se le puede sacar al error de un `functions.invoke`.
 *
 * `functions.invoke` no da el motivo: deja un `FunctionsHttpError` cuyo
 * `message` es siempre "non-2xx status code", y el motivo de verdad está en el
 * cuerpo de la respuesta, que hay que leer aparte. Los tres sitios que llaman
 * a `create-catechist` lo leían cada uno a su manera -- uno con `.text()`, los
 * otros dos con `.clone().json()` -- y los dos primeros se quedaban sin cuerpo
 * si el otro lo había leído ya.
 *
 * Esto lo lee **una vez** y devuelve las tres cosas, para que cada aviso siga
 * diciendo lo que decía:
 *
 * - `texto`: el cuerpo tal cual, o `null` si no había nada que leer;
 * - `razon`: el campo `error` del JSON, que es lo que estas funciones
 *   devuelven cuando fallan;
 * - `fallo`: por qué no se pudo leer, si no se pudo.
 */
export interface DetalleDelError {
  texto: string | null;
  razon: string | null;
  fallo: string | null;
}

export const detalleDelError = async (
  error: unknown
): Promise<DetalleDelError> => {
  const contexto = (error as { context?: unknown } | null)?.context;

  if (!(contexto instanceof Response)) {
    return { texto: null, razon: null, fallo: null };
  }

  let texto: string | null = null;

  try {
    // `clone()` porque quien reciba el error después puede querer leerlo:
    // un cuerpo solo se lee una vez.
    texto = await contexto.clone().text();
  } catch (e) {
    return { texto: null, razon: null, fallo: String(e) };
  }

  let razon: string | null = null;

  try {
    const cuerpo = JSON.parse(texto ?? "");
    const suyo = (cuerpo as { error?: unknown } | null)?.error;

    if (typeof suyo === "string" && suyo) razon = suyo;
  } catch {
    // No era JSON. `texto` sigue valiendo.
  }

  return { texto: texto || null, razon, fallo: null };
};


/**
 * El aviso de que una edge function ha fallado: el prefijo de quien llama y lo
 * que se le haya podido sacar a la respuesta.
 *
 * Los tres sitios lo armaban distinto. Dos decían `: <razón>` y el tercero
 * `| body: <json crudo>` precedido de `res.error.name - res.error.message`,
 * que siempre es "FunctionsHttpError - non-2xx status code" y no dice nada.
 * Esta regla se queda con todo lo que informaba de los tres, por orden: la
 * razón que da la función, el cuerpo entero si no era JSON, y por qué no se
 * pudo leer si no se pudo.
 */
export const mensajeDeError = (
  prefijo: string,
  detalle: DetalleDelError
): string => {
  if (detalle.razon) return `${prefijo}: ${detalle.razon}`;
  if (detalle.texto) return `${prefijo} | body: ${detalle.texto}`;
  if (detalle.fallo) return `${prefijo} | (no pude leer body: ${detalle.fallo})`;

  return prefijo;
};


// ---------------------------------------------------------------------------
// Reutilizar el perfil de un monitor
// ---------------------------------------------------------------------------

/**
 * Qué hacer con el perfil que ya tiene ese correo al dar acceso a un monitor.
 *
 * Pasa cuando un intento anterior creó el usuario y se quedó sin vincular. Se
 * reutiliza **solo** si es de la misma etapa y no es el de otro monitor: así
 * un correo escrito por error no engancha la ficha con otra persona.
 *
 * La decisión se queda pura y entera en un sitio porque es la única parte de
 * `promoteMonitorToUser` que puede equivocarse de persona.
 */
export type PerfilParaMonitor =
  | { clase: "libre" }
  | { clase: "de-otro-monitor" }
  | { clase: "de-otra-etapa"; nombre: string }
  | { clase: "reutilizable"; id: string };

export const perfilParaMonitor = (
  existente: FilaDePerfil | null | undefined,
  etapaDelMonitor: Stage,
  perfilesDeMonitores: readonly (string | null | undefined)[],
  correo: string
): PerfilParaMonitor => {
  if (!existente) return { clase: "libre" };

  if (perfilesDeMonitores.includes(existente.id)) {
    return { clase: "de-otro-monitor" };
  }

  if (((existente.stage as Stage | null) ?? null) !== etapaDelMonitor) {
    return { clase: "de-otra-etapa", nombre: existente.name || correo };
  }

  return { clase: "reutilizable", id: existente.id };
};

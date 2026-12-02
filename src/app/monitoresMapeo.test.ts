/**
 * La prueba del mapeo de los monitores.
 *
 * Las funciones `como*` son copias literales de los tres mapeos que había
 * -- `loaders.loadMonitors`, `addMonitor` y `ensureCoordinatorMonitorRow` --,
 * y están aquí para demostrar que uno solo dice lo mismo. A diferencia del
 * censo, estos tres ya discrepaban en dos cosas, y eso se dice en voz alta más
 * abajo.
 *
 * Esto es una prueba y no un chequeo de tipos a propósito: `tsc --noEmit` no
 * está en el build y tiene 168 errores previos. `npm test` sí corre.
 */

import { describe, expect, it } from "vitest";

import { isMonitorStage } from "../utils/stages";
import type { Monitor } from "../utils/monitors";
import {
  COLUMNAS,
  deEtapasDeMonitores,
  filaAMonitor,
  filaDeAlta,
  filaDeCoordinador,
  filaDeEdicion,
  rutaDeFoto,
  toMonitorName,
} from "./monitoresMapeo";


// ---------------------------------------------------------------------------
// Los tres mapeos viejos, copiados tal cual
// ---------------------------------------------------------------------------

/** `loadMonitors`, loaders.ts. Sin el `await signMediaUrl`, que no es mapeo. */
const comoLoadMonitors = (row: any) => ({
  id: row.id,
  stage: row.stage,
  name: row.name ?? "",
  email: row.email ?? "",
  phone: row.phone ?? "",
  birthDate: row.birth_date ? String(row.birth_date).slice(0, 10) : "",
  photoPath: row.photo_path ?? null,
  photo: "",
  role: row.role ?? "monitor",
  active: row.active !== false,
  profileId: row.profile_id ?? null,
  notes: row.notes ?? "",
  attendanceHistory: [],
});

/** `addMonitor`, App.tsx. */
const comoAddMonitor = (data: any) => ({
  id: data.id,
  stage: data.stage,
  name: data.name ?? "",
  email: data.email ?? "",
  phone: data.phone ?? "",
  birthDate: data.birth_date ? String(data.birth_date).slice(0, 10) : "",
  photoPath: data.photo_path ?? null,
  photo: "",
  role: data.role ?? "monitor",
  active: data.active !== false,
  profileId: data.profile_id ?? null,
  notes: data.notes ?? "",
  attendanceHistory: [],
});

/** `ensureCoordinatorMonitorRow`, App.tsx. El `role` iba a pelo. */
const comoEnsureCoordinator = (data: any) => ({
  id: data.id,
  stage: data.stage,
  name: data.name ?? "",
  email: data.email ?? "",
  phone: data.phone ?? "",
  birthDate: data.birth_date ? String(data.birth_date).slice(0, 10) : "",
  photoPath: data.photo_path ?? null,
  photo: "",
  role: "coordinator",
  active: data.active !== false,
  profileId: data.profile_id ?? null,
  notes: data.notes ?? "",
  attendanceHistory: [],
});

/** El payload del alta en `addMonitor`. */
const comoPayloadDeAlta = (input: any) => ({
  stage: input.stage,
  name: toMonitorName(input.name),
  email: input.email || null,
  phone: input.phone || null,
  birth_date: input.birthDate || null,
  notes: input.notes || null,
});

/** El payload de la edición en `updateMonitor`. */
const comoPayloadDeEdicion = (monitor: any) => ({
  stage: monitor.stage,
  name: toMonitorName(monitor.name),
  email: monitor.email || null,
  phone: monitor.phone || null,
  birth_date: monitor.birthDate || null,
  notes: monitor.notes || null,
  active: monitor.active,
});

/** El payload del insert de `ensureCoordinatorMonitorRow`. */
const comoPayloadDeCoordinador = (user: any, stage: any) => ({
  stage,
  name: toMonitorName(user.name),
  email: user.email || null,
  birth_date: user.birthDate || null,
  role: "coordinator",
  profile_id: user.id,
});


const FILA = {
  id: "mo-1",
  stage: "postcommunion",
  name: "JOSÉ PELÁEZ",
  email: "jose@example.org",
  phone: "600000000",
  birth_date: "2004-05-17",
  photo_path: "monitors/mo-1/avatar.jpg",
  role: "monitor",
  active: true,
  profile_id: "pe-9",
  notes: "Lleva el grupo de los sábados",
};

const FILA_VACIA = { id: "mo-2", stage: "communion" };


describe("filaAMonitor", () => {
  it("mapea los once campos", () => {
    expect(filaAMonitor(FILA)).toEqual({
      id: "mo-1",
      stage: "postcommunion",
      name: "JOSÉ PELÁEZ",
      email: "jose@example.org",
      phone: "600000000",
      birthDate: "2004-05-17",
      photoPath: "monitors/mo-1/avatar.jpg",
      photo: "",
      role: "monitor",
      active: true,
      profileId: "pe-9",
      notes: "Lleva el grupo de los sábados",
      attendanceHistory: [],
    });
  });

  it("los nulos se leen como cadena vacía, que es lo que dice el tipo", () => {
    expect(filaAMonitor(FILA_VACIA)).toEqual({
      id: "mo-2",
      stage: "communion",
      name: "",
      email: "",
      phone: "",
      birthDate: "",
      photoPath: null,
      photo: "",
      role: "monitor",
      active: true,
      profileId: null,
      notes: "",
      attendanceHistory: [],
    });
  });

  it("`active` solo es false si la columna lo dice; un nulo es activo", () => {
    expect(filaAMonitor({ ...FILA, active: false }).active).toBe(false);
    expect(filaAMonitor({ ...FILA, active: null }).active).toBe(true);
    expect(filaAMonitor({ ...FILA, active: undefined }).active).toBe(true);
  });

  it("la foto nunca sale firmada desde aquí", () => {
    expect(filaAMonitor(FILA).photo).toBe("");
    expect(rutaDeFoto(FILA)).toBe("monitors/mo-1/avatar.jpg");
    expect(rutaDeFoto(FILA_VACIA)).toBe(null);
  });

  it("recorta la hora de la fecha de nacimiento", () => {
    expect(filaAMonitor({ ...FILA, birth_date: "2004-05-17T00:00:00Z" }).birthDate)
      .toBe("2004-05-17");
  });

  it("el historial sale vacío: la asistencia es del libro, no de esta tabla", () => {
    expect(filaAMonitor(FILA).attendanceHistory).toEqual([]);
  });

  it("las columnas son las que pedían las tres consultas", () => {
    expect(COLUMNAS).toBe(
      "id, stage, name, email, phone, birth_date, photo_path, role, active, profile_id, notes"
    );
  });
});


describe("filaAMonitor dice lo mismo que los tres mapeos viejos", () => {
  const FILAS = [FILA, FILA_VACIA, { ...FILA, active: false, role: "coordinator" }];

  it("igual que loadMonitors", () => {
    for (const fila of FILAS) {
      expect(filaAMonitor(fila)).toEqual(comoLoadMonitors(fila));
    }
  });

  it("igual que addMonitor", () => {
    for (const fila of FILAS) {
      expect(filaAMonitor(fila)).toEqual(comoAddMonitor(fila));
    }
  });

  /**
   * La primera de las dos diferencias que ya existían:
   * `ensureCoordinatorMonitorRow` ponía `role: "coordinator"` a pelo, sin
   * mirar lo que devolvía la fila. Hoy no se nota porque inserta con ese rol,
   * así que la fila vuelve con él; pero si alguna vez la base de datos
   * devolviera otro, aquella copia mentía y esta no.
   */
  it("igual que ensureCoordinatorMonitorRow cuando la fila trae coordinator", () => {
    const fila = { ...FILA, role: "coordinator" };

    expect(filaAMonitor(fila)).toEqual(comoEnsureCoordinator(fila));
  });

  it("y se separa de ella cuando la fila trae otro rol, a propósito", () => {
    const fila = { ...FILA, role: "monitor" };

    expect(comoEnsureCoordinator(fila).role).toBe("coordinator");
    expect(filaAMonitor(fila).role).toBe("monitor");
  });
});


/**
 * La segunda diferencia: solo el lector filtraba la caché offline por etapa.
 * Los otros dos no filtraban nada, pero tampoco leían la caché, así que la
 * regla del lector es la que vale y ahora está en un sitio.
 */
describe("deEtapasDeMonitores", () => {
  const monitores = [
    { id: "a", stage: "communion" },
    { id: "b", stage: "postcommunion" },
    { id: "c", stage: "confirmation" },
    { id: "d", stage: "inventada" },
  ] as unknown as Monitor[];

  it("descarta lo que no es de una etapa de monitores", () => {
    expect(deEtapasDeMonitores(monitores).map((m) => m.id)).toEqual(["a", "b"]);
  });

  it("dice lo mismo que el filtro que había en loadMonitors", () => {
    expect(deEtapasDeMonitores(monitores)).toEqual(
      monitores.filter((monitor) => isMonitorStage(monitor.stage))
    );
  });

  it("no toca la lista original", () => {
    const copia = [...monitores];
    deEtapasDeMonitores(monitores);
    expect(monitores).toEqual(copia);
  });
});


describe("lo que se escribe", () => {
  const DATOS = {
    stage: "communion" as const,
    name: "  ana ruiz  ",
    email: "",
    phone: "600111222",
    birthDate: "",
    notes: "",
  };

  it("el alta pone el nombre en mayúsculas y los vacíos a null", () => {
    expect(filaDeAlta(DATOS)).toEqual({
      stage: "communion",
      name: "ANA RUIZ",
      email: null,
      phone: "600111222",
      birth_date: null,
      notes: null,
    });
  });

  it("el alta NO manda `active`: lo pone la columna", () => {
    expect(Object.keys(filaDeAlta(DATOS)).includes("active")).toBe(false);
  });

  it("la edición es el alta más `active`", () => {
    expect(filaDeEdicion({ ...DATOS, active: false })).toEqual({
      ...filaDeAlta(DATOS),
      active: false,
    });
  });

  it("la ficha de un coordinador no manda teléfono ni notas", () => {
    expect(
      filaDeCoordinador(
        { id: "pe-1", name: "luis gil", email: "luis@example.org", birthDate: "" },
        "postcommunion"
      )
    ).toEqual({
      stage: "postcommunion",
      name: "LUIS GIL",
      email: "luis@example.org",
      birth_date: null,
      role: "coordinator",
      profile_id: "pe-1",
    });
  });

  it("los tres payloads son los que había", () => {
    expect(filaDeAlta(DATOS)).toEqual(comoPayloadDeAlta(DATOS));

    expect(filaDeEdicion({ ...DATOS, active: true })).toEqual(
      comoPayloadDeEdicion({ ...DATOS, active: true })
    );

    const usuario = {
      id: "pe-1",
      name: "luis gil",
      email: "luis@example.org",
      birthDate: "1999-01-02",
    };

    expect(filaDeCoordinador(usuario, "communion")).toEqual(
      comoPayloadDeCoordinador(usuario, "communion")
    );
  });

  it("van y vuelven: lo escrito se lee igual", () => {
    const fila = filaDeEdicion({ ...DATOS, active: true });
    const monitor = filaAMonitor({ id: "mo-9", ...fila });

    expect(monitor.name).toBe("ANA RUIZ");
    expect(monitor.phone).toBe("600111222");
    expect(monitor.email).toBe("");
    expect(monitor.notes).toBe("");
    expect(monitor.active).toBe(true);
  });
});


describe("toMonitorName", () => {
  it("recorta y pone en mayúsculas, respetando los acentos", () => {
    expect(toMonitorName("  josé peláez ")).toBe("JOSÉ PELÁEZ");
  });

  it("es lo mismo que hace el trigger: upper(btrim(name))", () => {
    // monitors_name_upper.sql. La copia del cliente existe para que el estado
    // local coincida con la fila sin volver a leerla.
    for (const nombre of ["ana", " ANA ", "José Peláez", "maría-luz"]) {
      expect(toMonitorName(nombre)).toBe(nombre.trim().toUpperCase());
    }
  });
});

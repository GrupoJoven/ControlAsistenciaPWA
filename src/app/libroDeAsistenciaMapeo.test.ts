/**
 * La prueba del mapeo del libro de asistencia.
 *
 * Se escribe ANTES de tocar a los cuatro lectores y los tres escritores: lo
 * que valida es que lo nuevo dice lo mismo que lo viejo, así que lo viejo
 * tiene que estar todavía ahí para copiarlo. Las funciones `como*` de abajo
 * son copias literales de lo que había en `App.tsx`, `CatechistManager.tsx` y
 * `loaders.ts`, y están aquí para eso.
 *
 * Esto es una prueba y no un chequeo de tipos a propósito: `tsc --noEmit` no
 * está en el build y tiene 168 errores previos, así que un error de tipos aquí
 * no lo vería nadie. `npm test` sí corre.
 */

import { describe, expect, it } from "vitest";

import {
  CASILLAS_CATEQUESIS,
  CASILLAS_COMUNION,
  CASILLAS_POSTCOMUNION,
} from "../domain/asistencia";
import type { AttendanceStatus } from "../../types";
import {
  LISTA_DE_ALUMNOS,
  LISTA_DE_CATEQUISTAS,
  LISTA_DE_MONITORES,
  casillasSiguientes,
  columnasDeDia,
  columnasDeOcasion,
  conflictoDeDia,
  conflictoDeOcasion,
  diaDeAlumnoAFila,
  diaDeCatequistaAFila,
  estadoLeido,
  filaADiaDeAlumno,
  filaADiaDeCatequista,
  filaADiaDeMonitor,
  filaAOcasionDeCatequista,
  filaAOcasionDeMonitor,
  filaDeDia,
  filaDeOcasion,
  ocasionDeCatequistaAFila,
  soloElDia,
} from "./libroDeAsistenciaMapeo";


// ---------------------------------------------------------------------------
// Las tres implementaciones viejas, copiadas tal cual
// ---------------------------------------------------------------------------

/** `persistStudentAttendance`, App.tsx. */
const comoAlumnos = (
  current: { catechism?: any; mass?: any } | null,
  type: "catechism" | "mass",
  status: AttendanceStatus
) => ({
  catechism: type === "catechism" ? status : (current?.catechism ?? "absent"),
  mass: type === "mass" ? status : (current?.mass ?? "absent"),
});

/** `updateCatechistAttendance`, App.tsx. */
const comoCatequistas = (
  current: { catechism?: any; mass?: any } | null,
  subType: "catechism" | "mass",
  safeStatus: AttendanceStatus
) => ({
  catechism: subType === "catechism" ? safeStatus : (current?.catechism ?? "absent"),
  mass: subType === "mass" ? safeStatus : (current?.mass ?? "absent"),
});

/** `updateMonitorAttendance`, App.tsx. */
const comoMonitores = (
  current: { activity?: any; mass?: any } | null,
  slot: "activity" | "mass",
  status: AttendanceStatus,
  hasMass: boolean
) => ({
  activity: slot === "activity" ? status : (current?.activity ?? "absent"),
  mass: hasMass
    ? (slot === "mass" ? status : (current?.mass ?? "absent"))
    : null,
});

/** `loadAttendance`, loaders.ts. El que NO ponía por defecto nada. */
const comoLoadAttendance = (record: any) => ({
  date: String(record.date),
  catechism: record.catechism as any,
  mass: record.mass as any,
});

/** `loadMonitorAttendance`, loaders.ts. */
const comoLoadMonitorAttendance = (row: any) => ({
  type: "activity",
  date: String(row.date).slice(0, 10),
  activity: (row.activity ?? "absent") as AttendanceStatus,
  mass: (row.mass ?? "absent") as AttendanceStatus,
});

/** La carga inicial de catequistas, App.tsx (encima de la vista). */
const comoAppInicial = (r: any) => ({
  type: "class" as any,
  date: String(r.date),
  catechism: (r.catechism ?? "absent") as any,
  mass: (r.mass ?? "absent") as any,
});

/** `loadFullHistoryFromDB`, CatechistManager.tsx. */
const comoCatechistManager = (r: any) => ({
  catechism: (r.catechism ?? "absent") as AttendanceStatus,
  mass: (r.mass ?? "absent") as AttendanceStatus,
});

/** El guardado en bloque de CatechistManager.tsx. */
const comoBloqueDeCatequista = (perfilId: string, r: any) => ({
  profile_id: perfilId,
  date: r.date,
  catechism: r.catechism ?? "absent",
  mass: r.mass ?? "absent",
});

const comoBloqueDeOcasionDeCatequista = (perfilId: string, r: any) => ({
  profile_id: perfilId,
  event_id: r.refId!,
  date: r.date,
  status: r.status ?? "absent",
});


const ESTADOS: AttendanceStatus[] = ["present", "absent", "late"];
const ACTUALES = [
  null,
  {},
  { catechism: "present", mass: "late", activity: "present" },
  { catechism: "late", mass: "absent", activity: "absent" },
  { catechism: null, mass: null, activity: null },
] as any[];


describe("las tres listas", () => {
  it("derivan las claves de upsert que estaban escritas a mano", () => {
    expect(conflictoDeDia(LISTA_DE_ALUMNOS)).toBe("student_id,date");
    expect(conflictoDeDia(LISTA_DE_CATEQUISTAS)).toBe("profile_id,date");
    expect(conflictoDeDia(LISTA_DE_MONITORES)).toBe("monitor_id,date");

    expect(conflictoDeOcasion(LISTA_DE_CATEQUISTAS)).toBe(
      "profile_id,event_id,date"
    );
    expect(conflictoDeOcasion(LISTA_DE_MONITORES)).toBe(
      "monitor_id,event_id,date"
    );
  });

  it("derivan las columnas que estaban escritas a mano", () => {
    expect(columnasDeDia(LISTA_DE_ALUMNOS)).toBe(
      "student_id, date, catechism, mass"
    );
    expect(columnasDeDia(LISTA_DE_CATEQUISTAS)).toBe(
      "profile_id, date, catechism, mass"
    );
    expect(columnasDeDia(LISTA_DE_MONITORES)).toBe(
      "monitor_id, date, activity, mass"
    );

    expect(columnasDeOcasion(LISTA_DE_CATEQUISTAS)).toBe(
      "profile_id, event_id, date, status"
    );
    expect(columnasDeOcasion(LISTA_DE_MONITORES)).toBe(
      "monitor_id, event_id, date, status"
    );
  });

  it("solo los alumnos no tienen tabla de ocasiones", () => {
    expect(LISTA_DE_ALUMNOS.ocasiones).toBeUndefined();
    expect(LISTA_DE_CATEQUISTAS.ocasiones).toBe("catechist_attendance_events");
    expect(LISTA_DE_MONITORES.ocasiones).toBe("monitor_attendance_events");
  });
});


describe("casillasSiguientes", () => {
  it("marca la casilla y deja la otra como estaba", () => {
    const actual = { catechism: "present", mass: "late" } as any;

    expect(
      casillasSiguientes(
        LISTA_DE_ALUMNOS,
        CASILLAS_CATEQUESIS,
        actual,
        "catechism",
        "absent"
      )
    ).toEqual({ catechism: "absent", mass: "late" });

    expect(
      casillasSiguientes(
        LISTA_DE_ALUMNOS,
        CASILLAS_CATEQUESIS,
        actual,
        "mass",
        "present"
      )
    ).toEqual({ catechism: "present", mass: "present" });
  });

  it("sin fila previa, la otra casilla es una ausencia", () => {
    expect(
      casillasSiguientes(
        LISTA_DE_ALUMNOS,
        CASILLAS_CATEQUESIS,
        null,
        "catechism",
        "present"
      )
    ).toEqual({ catechism: "present", mass: "absent" });
  });

  it("una columna nula de la fila previa es una ausencia", () => {
    expect(
      casillasSiguientes(
        LISTA_DE_ALUMNOS,
        CASILLAS_CATEQUESIS,
        { catechism: null, mass: null } as any,
        "mass",
        "late"
      )
    ).toEqual({ catechism: "absent", mass: "late" });
  });

  it("comunión escribe la misa a null, y no por un caso especial", () => {
    expect(
      casillasSiguientes(
        LISTA_DE_MONITORES,
        CASILLAS_COMUNION,
        { activity: "late", mass: "present" } as any,
        "activity",
        "present"
      )
    ).toEqual({ activity: "present", mass: null });
  });

  it("postcomunión escribe las dos", () => {
    expect(
      casillasSiguientes(
        LISTA_DE_MONITORES,
        CASILLAS_POSTCOMUNION,
        { activity: "late" } as any,
        "mass",
        "present"
      )
    ).toEqual({ activity: "late", mass: "present" });
  });

  it("no inventa columnas que la tabla no tiene", () => {
    const escritas = casillasSiguientes(
      LISTA_DE_ALUMNOS,
      CASILLAS_CATEQUESIS,
      null,
      "catechism",
      "present"
    );

    expect(Object.keys(escritas).sort()).toEqual(["catechism", "mass"]);

    const deMonitor = casillasSiguientes(
      LISTA_DE_MONITORES,
      CASILLAS_POSTCOMUNION,
      null,
      "activity",
      "present"
    );

    expect(Object.keys(deMonitor).sort()).toEqual(["activity", "mass"]);
  });
});


describe("casillasSiguientes dice lo mismo que las tres versiones viejas", () => {
  it("alumnos", () => {
    for (const actual of ACTUALES) {
      for (const casilla of ["catechism", "mass"] as const) {
        for (const estado of ESTADOS) {
          expect(
            casillasSiguientes(
              LISTA_DE_ALUMNOS,
              CASILLAS_CATEQUESIS,
              actual,
              casilla,
              estado
            )
          ).toEqual(comoAlumnos(actual, casilla, estado));
        }
      }
    }
  });

  it("catequistas", () => {
    for (const actual of ACTUALES) {
      for (const casilla of ["catechism", "mass"] as const) {
        for (const estado of ESTADOS) {
          expect(
            casillasSiguientes(
              LISTA_DE_CATEQUISTAS,
              CASILLAS_CATEQUESIS,
              actual,
              casilla,
              estado
            )
          ).toEqual(comoCatequistas(actual, casilla, estado));
        }
      }
    }
  });

  it("monitores de postcomunión", () => {
    for (const actual of ACTUALES) {
      for (const casilla of ["activity", "mass"] as const) {
        for (const estado of ESTADOS) {
          expect(
            casillasSiguientes(
              LISTA_DE_MONITORES,
              CASILLAS_POSTCOMUNION,
              actual,
              casilla,
              estado
            )
          ).toEqual(comoMonitores(actual, casilla, estado, true));
        }
      }
    }
  });

  it("monitores de comunión", () => {
    for (const actual of ACTUALES) {
      for (const estado of ESTADOS) {
        expect(
          casillasSiguientes(
            LISTA_DE_MONITORES,
            CASILLAS_COMUNION,
            actual,
            "activity",
            estado
          )
        ).toEqual(comoMonitores(actual, "activity", estado, false));
      }
    }
  });
});


describe("las filas que se escriben", () => {
  it("pone la columna de la persona que toca", () => {
    expect(
      filaDeDia(LISTA_DE_ALUMNOS, "al-1", "2026-11-05", {
        catechism: "present",
        mass: "absent",
      })
    ).toEqual({
      student_id: "al-1",
      date: "2026-11-05",
      catechism: "present",
      mass: "absent",
    });

    expect(
      filaDeDia(LISTA_DE_MONITORES, "mo-1", "2026-11-05", {
        activity: "late",
        mass: null,
      })
    ).toEqual({
      monitor_id: "mo-1",
      date: "2026-11-05",
      activity: "late",
      mass: null,
    });
  });

  it("la de una ocasión lleva el evento y la fecha", () => {
    expect(
      filaDeOcasion(LISTA_DE_CATEQUISTAS, "pe-1", "ev-9", "2026-10-01", "present")
    ).toEqual({
      profile_id: "pe-1",
      event_id: "ev-9",
      date: "2026-10-01",
      status: "present",
    });
  });
});


describe("estadoLeido", () => {
  it("una columna nula es una ausencia", () => {
    expect(estadoLeido(null)).toBe("absent");
    expect(estadoLeido(undefined)).toBe("absent");
  });

  it("deja pasar los tres estados", () => {
    for (const estado of ESTADOS) expect(estadoLeido(estado)).toBe(estado);
  });
});


describe("soloElDia", () => {
  it("una columna date pasa tal cual", () => {
    expect(soloElDia("2026-11-05")).toBe("2026-11-05");
  });

  it("si alguna vez llegara con hora, se queda el día", () => {
    expect(soloElDia("2026-11-05T19:30:00+01:00")).toBe("2026-11-05");
  });

  it("sin fecha no revienta", () => {
    expect(soloElDia(null)).toBe("");
  });
});


describe("de fila a registro", () => {
  it("un día de alumno", () => {
    expect(
      filaADiaDeAlumno({ date: "2026-11-05", catechism: "late", mass: "present" })
    ).toEqual({ date: "2026-11-05", catechism: "late", mass: "present" });
  });

  it("un día de catequista lleva el tipo", () => {
    expect(
      filaADiaDeCatequista({ date: "2026-11-05", catechism: "present", mass: null })
    ).toEqual({
      type: "class",
      date: "2026-11-05",
      catechism: "present",
      mass: "absent",
    });
  });

  it("una ocasión de catequista lleva el refId", () => {
    expect(
      filaAOcasionDeCatequista({
        date: "2026-10-01",
        event_id: "ev-9",
        status: "late",
      })
    ).toEqual({
      type: "event",
      refId: "ev-9",
      date: "2026-10-01",
      status: "late",
    });
  });

  it("un día de monitor usa activity", () => {
    expect(
      filaADiaDeMonitor({ date: "2026-11-05", activity: "present", mass: null })
    ).toEqual({
      type: "activity",
      date: "2026-11-05",
      activity: "present",
      mass: "absent",
    });
  });

  it("una ocasión de monitor", () => {
    expect(
      filaAOcasionDeMonitor({
        date: "2026-10-01",
        event_id: "ev-9",
        status: "present",
      })
    ).toEqual({
      type: "event",
      refId: "ev-9",
      date: "2026-10-01",
      status: "present",
    });
  });
});


describe("los lectores dicen lo mismo que los viejos", () => {
  const FILAS = [
    { date: "2026-11-05", catechism: "present", mass: "late", activity: "present" },
    { date: "2026-11-12", catechism: "absent", mass: "absent", activity: "late" },
    { date: "2026-11-19", catechism: null, mass: null, activity: null },
  ];

  it("monitores: igual que loadMonitorAttendance", () => {
    for (const fila of FILAS) {
      expect(filaADiaDeMonitor(fila)).toEqual(comoLoadMonitorAttendance(fila));
    }
  });

  it("catequistas: igual que la carga inicial de App", () => {
    for (const fila of FILAS) {
      expect(filaADiaDeCatequista(fila)).toEqual(comoAppInicial(fila));
    }
  });

  it("catequistas: igual que el lector de CatechistManager", () => {
    for (const fila of FILAS) {
      const nuevo = filaADiaDeCatequista(fila);

      expect({ catechism: nuevo.catechism, mass: nuevo.mass }).toEqual(
        comoCatechistManager(fila)
      );
    }
  });

  /**
   * La única diferencia de toda la mudanza, y es a propósito: `loadAttendance`
   * dejaba pasar el `null` de una columna, mientras que los otros tres
   * lectores lo convertían en "absent". Ahora los cuatro hacen lo mismo.
   *
   * No cambia nada de lo que se ve: nadie distingue `null` de "absent" --
   * los seis sitios que pintan una casilla comparan con "present" y "late", y
   * `puntosDeEstado(null)` ya daba 0, igual que una ausencia.
   */
  it("alumnos: igual que loadAttendance salvo en la columna nula", () => {
    for (const fila of FILAS.slice(0, 2)) {
      expect(filaADiaDeAlumno(fila)).toEqual(comoLoadAttendance(fila));
    }

    const conNulos = FILAS[2];

    expect(comoLoadAttendance(conNulos)).toEqual({
      date: "2026-11-19",
      catechism: null,
      mass: null,
    });

    expect(filaADiaDeAlumno(conNulos)).toEqual({
      date: "2026-11-19",
      catechism: "absent",
      mass: "absent",
    });
  });
});


describe("de registro a fila, para los guardados en bloque", () => {
  const DEL_CATEQUISTA = [
    { type: "class", date: "2026-11-05", catechism: "present", mass: "late" },
    { type: "class", date: "2026-11-12", catechism: undefined, mass: undefined },
  ] as any[];

  const OCASIONES = [
    { type: "event", date: "2026-10-01", refId: "ev-9", status: "present" },
    { type: "event", date: "2026-10-08", refId: "ev-10", status: undefined },
  ] as any[];

  it("los días de un catequista, igual que CatechistManager", () => {
    for (const r of DEL_CATEQUISTA) {
      expect(diaDeCatequistaAFila("pe-1", r)).toEqual(
        comoBloqueDeCatequista("pe-1", r)
      );
    }
  });

  it("las ocasiones de un catequista, igual que CatechistManager", () => {
    for (const r of OCASIONES) {
      expect(ocasionDeCatequistaAFila("pe-1", r)).toEqual(
        comoBloqueDeOcasionDeCatequista("pe-1", r)
      );
    }
  });

  it("los días de un alumno", () => {
    expect(
      diaDeAlumnoAFila("al-1", {
        date: "2026-11-05",
        catechism: "late",
        mass: "present",
      })
    ).toEqual({
      student_id: "al-1",
      date: "2026-11-05",
      catechism: "late",
      mass: "present",
    });
  });

  it("y van y vuelven", () => {
    const fila = diaDeAlumnoAFila("al-1", {
      date: "2026-11-05",
      catechism: "late",
      mass: "absent",
    });

    expect(filaADiaDeAlumno(fila as any)).toEqual({
      date: "2026-11-05",
      catechism: "late",
      mass: "absent",
    });
  });
});

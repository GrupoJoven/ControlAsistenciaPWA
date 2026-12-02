/**
 * El mapeo de las incidencias, comprobado contra lo que había.
 *
 * `comoClaveVieja`, `comoPayloadViejo`, `comoCoordinadoresViejos`,
 * `comoAvisosDeAltaViejos`, `comoAvisosDeBajaViejos` y `comoPuedeBorrarViejo`
 * son copias literales de `IncidentsManager.tsx`. Lo que se prueba es que lo
 * nuevo dice lo mismo, y en el único sitio donde a propósito no dice lo mismo
 * hay una prueba que lo deja por escrito (ver `grupoDeLaFila`).
 *
 * La clave de la caché se compara carácter por carácter porque es un contrato
 * con lo que ya hay guardado en los móviles.
 *
 * Mutado para comprobar que no pasan por vacío: si la clave cambia de orden o
 * de separador, si el alta deja de mandar `profile_id`, si el reparto deja de
 * quitar al coordinador que ya está entre los del grupo, si las dos
 * redacciones se cruzan, o si `puedeBorrar` se queda solo con el autor,
 * alguna de estas falla.
 */

import { describe, expect, it } from "vitest";
import {
  COLUMNAS,
  avisosDeAlta,
  avisosDeBaja,
  catequistasDelGrupo,
  claveEnCache,
  coordinadoresDelGrupo,
  fechaParaAviso,
  filaDeAlta,
  grupoDeLaFila,
  nombreDelAlumno,
  puedeBorrar,
  quienBorra,
  soloElDia,
  type AlumnosPorId,
  type FilaDeIncidencia,
  type Reparto,
} from "./incidenciasMapeo";


// ---------------------------------------------------------------------------
// Lo que había
// ---------------------------------------------------------------------------

const comoClaveVieja = (
  currentUserId: string,
  isCoordinator: boolean,
  effectiveGroupId: string,
  filterStudentId: string,
  filterProfileId: string
) =>
  [
    "incidents",
    currentUserId,
    isCoordinator ? "coordinator" : "catechist",
    effectiveGroupId || "all-groups",
    filterStudentId || "all-students",
    filterProfileId || "all-profiles",
  ].join("::");

const comoNormalizeDate = (d: string) => String(d).slice(0, 10);

const comoFechaDeAvisoVieja = (d: string) => {
  const value = comoNormalizeDate(d);
  if (!value) return "";
  return new Date(`${value}T00:00:00`).toLocaleDateString("es-ES");
};

const comoPayloadViejo = (
  sid: string,
  d: string,
  desc: string,
  currentUserId: string
) => {
  const payload: any = {
    student_id: sid,
    incident_date: d,
    description: desc,
    profile_id: currentUserId,
  };
  return payload;
};

const comoCoordinadoresViejos = (
  groupId: string,
  groups: any[],
  users: any[]
): string[] => {
  const groupStage = groups.find((g) => g.id === groupId)?.stage ?? null;

  const ids = users
    .filter((u) => u.role === "coordinator")
    .filter(
      (u) =>
        // isGlobalCoordinator: coordinator sin stage
        (u.role === "coordinator" && !u.stage) ||
        (groupStage !== null && (u.stages ?? []).includes(groupStage))
    )
    .map((u) => u.id);

  return Array.from(new Set<string>(ids));
};

/** Los bodies que mandaba el alta, en orden. */
const comoAvisosDeAltaViejos = (
  studentId: string,
  studentsById: Map<string, any>,
  groupCatechistLinks: any[],
  groups: any[],
  users: any[]
) => {
  const student = studentsById.get(studentId);
  const incidentGroupId = student?.groupId;

  if (!incidentGroupId) return [];

  const groupLinkedProfileIds = [
    ...new Set(
      groupCatechistLinks
        .filter((link) => link.group_id === incidentGroupId)
        .map((link) => link.profile_id)
    ),
  ];

  const coordinatorIds = comoCoordinadoresViejos(incidentGroupId, groups, users);

  const recipientsMyGroup = groupLinkedProfileIds;
  const recipientsOtherGroup = coordinatorIds.filter(
    (id) => !recipientsMyGroup.includes(id)
  );

  const bodies: any[] = [];

  if (recipientsMyGroup.length > 0) {
    bodies.push({
      title: "Nueva incidencia registrada",
      body: "Nueva incidencia registrada para un participante de tu grupo. Accede para ver más información.",
      url: "/",
      userIds: recipientsMyGroup,
    });
  }

  if (recipientsOtherGroup.length > 0) {
    bodies.push({
      title: "Nueva incidencia registrada",
      body: "Nueva incidencia registrada para un participante de otro grupo. Accede para ver más información.",
      url: "/",
      userIds: recipientsOtherGroup,
    });
  }

  return bodies;
};

/** Los bodies que mandaba la baja, en orden. Con su `student ?? mapa`. */
const comoAvisosDeBajaViejos = (
  row: any,
  currentUserName: string,
  studentsById: Map<string, any>,
  groupCatechistLinks: any[],
  groups: any[],
  users: any[]
) => {
  const student = row.student ?? studentsById.get(row.student_id);

  const incidentGroupId = row.student?.group_id ?? student?.groupId;

  if (!incidentGroupId) return [];

  const studentName =
    row.student?.name ?? student?.name ?? "Alumno desconocido";

  const deletedBy = currentUserName?.trim() || "Un usuario";

  const incidentDateText = comoFechaDeAvisoVieja(row.incident_date);

  const groupLinkedProfileIds = [
    ...new Set(
      groupCatechistLinks
        .filter((link) => link.group_id === incidentGroupId)
        .map((link) => link.profile_id)
    ),
  ];

  const coordinatorIds = comoCoordinadoresViejos(incidentGroupId, groups, users);

  const recipientsMyGroup = groupLinkedProfileIds;
  const recipientsOtherGroup = coordinatorIds.filter(
    (id) => !recipientsMyGroup.includes(id)
  );

  const myGroupBody =
    `${deletedBy} ha borrado una incidencia de ${studentName} ` +
    `(fecha: ${incidentDateText}).`;

  const otherGroupBody =
    `${deletedBy} ha borrado una incidencia de un participante de otro grupo: ${studentName} ` +
    `(fecha: ${incidentDateText}).`;

  const bodies: any[] = [];

  if (recipientsMyGroup.length > 0) {
    bodies.push({
      title: "Incidencia eliminada",
      body: myGroupBody,
      url: "/",
      userIds: recipientsMyGroup,
    });
  }

  if (recipientsOtherGroup.length > 0) {
    bodies.push({
      title: "Incidencia eliminada",
      body: otherGroupBody,
      url: "/",
      userIds: recipientsOtherGroup,
    });
  }

  return bodies;
};

const comoPuedeBorrarViejo = (r: any, currentUser: any) => {
  const isCoordinator = currentUser.role === "coordinator";
  return isCoordinator || r.profile_id === currentUser.id;
};


// ---------------------------------------------------------------------------
// Datos
// ---------------------------------------------------------------------------

/** Lo que de verdad viaja: lo que no sobreviva a un JSON no cuenta. */
const enElCable = (cuerpo: unknown) => JSON.parse(JSON.stringify(cuerpo));

const GRUPOS: any[] = [
  { id: "gr-1", name: "Comunión 1", stage: "communion", catechistIds: [] },
  { id: "gr-2", name: "Postcomunión 2", stage: "postcommunion", catechistIds: [] },
];

const USUARIOS: any[] = [
  // Catequista del grupo 1, que además es quien escribe.
  { id: "cat-1", name: "ANA", email: "", role: "catechist", stages: ["communion"] },
  { id: "cat-2", name: "LUIS", email: "", role: "catechist", stages: ["communion"] },
  // Coordinador global: sin stage.
  { id: "co-gl", name: "GLORIA", email: "", role: "coordinator", stage: null, stages: ["communion", "postcommunion"] },
  // Coordinador de comunión.
  { id: "co-co", name: "CARMEN", email: "", role: "coordinator", stage: "communion", stages: ["communion"] },
  // Coordinador de postcomunión: de lo del grupo 1 no se le avisa.
  { id: "co-po", name: "PABLO", email: "", role: "coordinator", stage: "postcommunion", stages: ["postcommunion"] },
];

const ENLACES = [
  { group_id: "gr-1", profile_id: "cat-1" },
  { group_id: "gr-1", profile_id: "cat-2" },
  // Repetido a propósito: el `new Set` estaba en las dos copias.
  { group_id: "gr-1", profile_id: "cat-2" },
  { group_id: "gr-2", profile_id: "cat-1" },
];

const ALUMNOS_POR_ID: Map<string, any> = new Map([
  ["al-1", { id: "al-1", name: "MARTA", groupId: "gr-1" }],
  ["al-2", { id: "al-2", name: "SIN GRUPO", groupId: null }],
]);

const REPARTO: Reparto = {
  grupos: GRUPOS,
  usuarios: USUARIOS,
  enlaces: ENLACES,
};

const FILA: FilaDeIncidencia = {
  incident_id: "in-1",
  registration_date: "2026-12-02",
  incident_date: "2026-11-30",
  description: "Llegó tarde.",
  student_id: "al-1",
  profile_id: "cat-1",
  student: { id: "al-1", name: "MARTA", group_id: "gr-1" },
  reporter: { id: "cat-1", name: "ANA" },
};


// ---------------------------------------------------------------------------
// Las pruebas
// ---------------------------------------------------------------------------

describe("la clave de la caché", () => {
  it("es la misma que había, carácter por carácter", () => {
    expect(
      claveEnCache({
        usuarioId: "cat-1",
        esCoordinador: false,
        grupoId: "gr-1",
        alumnoId: "al-1",
        perfilId: "cat-1",
      })
    ).toBe(comoClaveVieja("cat-1", false, "gr-1", "al-1", "cat-1"));
  });

  it("y también con los filtros vacíos, que es el caso de siempre", () => {
    expect(
      claveEnCache({
        usuarioId: "co-gl",
        esCoordinador: true,
        grupoId: "",
        alumnoId: "",
        perfilId: "",
      })
    ).toBe(comoClaveVieja("co-gl", true, "", "", ""));
  });

  it("dice literalmente esto", () => {
    expect(
      claveEnCache({
        usuarioId: "co-gl",
        esCoordinador: true,
        grupoId: "",
        alumnoId: "",
        perfilId: "",
      })
    ).toBe("incidents::co-gl::coordinator::all-groups::all-students::all-profiles");
  });

  it("el rol cambia la clave: un coordinador y un catequista no comparten copia", () => {
    const comunes = { usuarioId: "u", grupoId: "g", alumnoId: "", perfilId: "" };

    expect(claveEnCache({ ...comunes, esCoordinador: true })).not.toBe(
      claveEnCache({ ...comunes, esCoordinador: false })
    );
  });
});


describe("las columnas que se leen", () => {
  it("son las seis de la tabla y los dos recursos empotrados", () => {
    const sinEspacios = COLUMNAS.replace(/\s+/g, "");

    expect(sinEspacios).toBe(
      "incident_id,registration_date,incident_date,description,student_id," +
        "profile_id,student:students(id,name,group_id),reporter:profiles(id,name)"
    );
  });
});


describe("las fechas", () => {
  it("de una columna `date` no cambian nada", () => {
    expect(soloElDia("2026-11-30")).toBe("2026-11-30");
  });

  it("de un ISO se quedan en el día, que es para lo que sirve", () => {
    expect(soloElDia("2026-11-30T17:45:12.000Z")).toBe("2026-11-30");
    expect(soloElDia("2026-11-30T17:45:12.000Z")).toBe(
      comoNormalizeDate("2026-11-30T17:45:12.000Z")
    );
  });

  it("en un aviso se leen como las leía antes", () => {
    expect(fechaParaAviso("2026-11-30")).toBe(comoFechaDeAvisoVieja("2026-11-30"));
  });

  it("y una fecha vacía no pone 'Invalid Date'", () => {
    expect(fechaParaAviso("")).toBe("");
    expect(fechaParaAviso("")).toBe(comoFechaDeAvisoVieja(""));
  });
});


describe("la fila que se inserta", () => {
  it("es la misma que mandaba el componente", () => {
    expect(
      enElCable(
        filaDeAlta({
          alumnoId: "al-1",
          fecha: "2026-11-30",
          descripcion: "Llegó tarde.",
          autorId: "cat-1",
        })
      )
    ).toEqual(enElCable(comoPayloadViejo("al-1", "2026-11-30", "Llegó tarde.", "cat-1")));
  });

  it("manda `profile_id` aunque el trigger lo pise, y no manda `registration_date`", () => {
    const fila = filaDeAlta({
      alumnoId: "al-1",
      fecha: "2026-11-30",
      descripcion: "x",
      autorId: "cat-1",
    });

    expect(Object.keys(fila).sort()).toEqual([
      "description",
      "incident_date",
      "profile_id",
      "student_id",
    ]);
  });
});


describe("los coordinadores a los que avisar", () => {
  it("son los mismos que antes", () => {
    expect(coordinadoresDelGrupo("gr-1", GRUPOS, USUARIOS).sort()).toEqual(
      comoCoordinadoresViejos("gr-1", GRUPOS, USUARIOS).sort()
    );
  });

  it("el global y el de la etapa, no el de la otra", () => {
    expect(coordinadoresDelGrupo("gr-1", GRUPOS, USUARIOS).sort()).toEqual([
      "co-co",
      "co-gl",
    ]);
  });

  it("de un grupo que no existe, solo el global", () => {
    // Sin etapa que comparar, la segunda condición no se cumple nunca.
    expect(coordinadoresDelGrupo("gr-404", GRUPOS, USUARIOS)).toEqual(["co-gl"]);
    expect(coordinadoresDelGrupo("gr-404", GRUPOS, USUARIOS)).toEqual(
      comoCoordinadoresViejos("gr-404", GRUPOS, USUARIOS)
    );
  });
});


describe("los catequistas del grupo", () => {
  it("salen sin repetidos", () => {
    expect(catequistasDelGrupo("gr-1", ENLACES)).toEqual(["cat-1", "cat-2"]);
  });

  it("de un grupo sin enlaces, ninguno", () => {
    expect(catequistasDelGrupo("gr-404", ENLACES)).toEqual([]);
  });
});


describe("los avisos de que se ha registrado una incidencia", () => {
  it("son los mismos que mandaba el componente", () => {
    expect(enElCable(avisosDeAlta("al-1", ALUMNOS_POR_ID, REPARTO))).toEqual(
      enElCable(
        comoAvisosDeAltaViejos("al-1", ALUMNOS_POR_ID, ENLACES, GRUPOS, USUARIOS)
      )
    );
  });

  it("son dos: los del grupo y los coordinadores de fuera", () => {
    const avisos = avisosDeAlta("al-1", ALUMNOS_POR_ID, REPARTO);

    expect(avisos).toHaveLength(2);
    expect(avisos[0].userIds).toEqual(["cat-1", "cat-2"]);
    expect(avisos[0].body).toContain("de tu grupo");
    expect(avisos[1].userIds.sort()).toEqual(["co-co", "co-gl"]);
    expect(avisos[1].body).toContain("de otro grupo");
  });

  it("al coordinador que además es catequista del grupo no se le avisa dos veces", () => {
    const reparto: Reparto = {
      ...REPARTO,
      enlaces: [...ENLACES, { group_id: "gr-1", profile_id: "co-co" }],
    };

    const avisos = avisosDeAlta("al-1", ALUMNOS_POR_ID, reparto);

    expect(avisos[0].userIds).toContain("co-co");
    expect(avisos[1].userIds).not.toContain("co-co");
  });

  it("de un alumno sin grupo no sale ninguno", () => {
    expect(avisosDeAlta("al-2", ALUMNOS_POR_ID, REPARTO)).toEqual([]);
    expect(
      comoAvisosDeAltaViejos("al-2", ALUMNOS_POR_ID, ENLACES, GRUPOS, USUARIOS)
    ).toEqual([]);
  });

  it("de un alumno que no está en el mapa, tampoco", () => {
    expect(avisosDeAlta("al-404", ALUMNOS_POR_ID, REPARTO)).toEqual([]);
  });

  it("si el grupo no tiene catequistas, solo sale el de los de fuera", () => {
    const reparto: Reparto = { ...REPARTO, enlaces: [] };
    const avisos = avisosDeAlta("al-1", ALUMNOS_POR_ID, reparto);

    expect(avisos).toHaveLength(1);
    expect(avisos[0].body).toContain("de otro grupo");
  });
});


describe("los avisos de que se ha borrado una incidencia", () => {
  it("son los mismos que mandaba el componente", () => {
    expect(
      enElCable(avisosDeBaja(FILA, quienBorra({ name: "ANA" }), ALUMNOS_POR_ID, REPARTO))
    ).toEqual(
      enElCable(
        comoAvisosDeBajaViejos(FILA, "ANA", ALUMNOS_POR_ID, ENLACES, GRUPOS, USUARIOS)
      )
    );
  });

  it("dicen quién, de quién y de qué fecha", () => {
    const avisos = avisosDeBaja(FILA, quienBorra({ name: "ANA" }), ALUMNOS_POR_ID, REPARTO);

    expect(avisos[0].title).toBe("Incidencia eliminada");
    expect(avisos[0].body).toBe(
      `ANA ha borrado una incidencia de MARTA (fecha: ${fechaParaAviso("2026-11-30")}).`
    );
    expect(avisos[1].body).toBe(
      `ANA ha borrado una incidencia de un participante de otro grupo: MARTA (fecha: ${fechaParaAviso(
        "2026-11-30"
      )}).`
    );
  });

  it("sin nombre de quien borra, 'Un usuario'", () => {
    const avisos = avisosDeBaja(FILA, quienBorra({ name: "   " }), ALUMNOS_POR_ID, REPARTO);

    expect(avisos[0].body.startsWith("Un usuario ha borrado")).toBe(true);
  });

  it("del alumno que no vino empotrado sale el nombre del mapa", () => {
    const fila = { ...FILA, student: null };

    expect(
      enElCable(avisosDeBaja(fila, "ANA", ALUMNOS_POR_ID, REPARTO))
    ).toEqual(
      enElCable(
        comoAvisosDeBajaViejos(fila, "ANA", ALUMNOS_POR_ID, ENLACES, GRUPOS, USUARIOS)
      )
    );
    expect(avisosDeBaja(fila, "ANA", ALUMNOS_POR_ID, REPARTO)[0].body).toContain(
      "de MARTA"
    );
  });

  it("y si no está en ninguno de los dos, 'Alumno desconocido'", () => {
    const fila = { ...FILA, student: null, student_id: "al-404" };

    expect(nombreDelAlumno(fila, ALUMNOS_POR_ID)).toBe("Alumno desconocido");
    // Sin grupo tampoco hay aviso, igual que antes.
    expect(avisosDeBaja(fila, "ANA", ALUMNOS_POR_ID, REPARTO)).toEqual([]);
  });
});


describe("el grupo de la fila, donde las dos copias no decían lo mismo", () => {
  it("el empotrado manda", () => {
    expect(grupoDeLaFila(FILA, ALUMNOS_POR_ID)).toBe("gr-1");
  });

  it("si no vino empotrado, el del mapa", () => {
    expect(grupoDeLaFila({ ...FILA, student: null }, ALUMNOS_POR_ID)).toBe("gr-1");
  });

  it("si vino empotrado SIN grupo, el del mapa: aquí la copia vieja del aviso se rendía", () => {
    const fila = {
      ...FILA,
      student: { id: "al-1", name: "MARTA", group_id: null },
    };

    // Lo nuevo (y lo que ya hacía la lista) sigue mirando el mapa...
    expect(grupoDeLaFila(fila, ALUMNOS_POR_ID)).toBe("gr-1");
    expect(avisosDeBaja(fila, "ANA", ALUMNOS_POR_ID, REPARTO)).toHaveLength(2);

    // ...y la copia del aviso de borrado no, así que no mandaba nada.
    expect(
      comoAvisosDeBajaViejos(fila, "ANA", ALUMNOS_POR_ID, ENLACES, GRUPOS, USUARIOS)
    ).toEqual([]);
  });

  it("de un alumno que de verdad no tiene grupo, nada", () => {
    expect(
      grupoDeLaFila({ ...FILA, student: null, student_id: "al-2" }, ALUMNOS_POR_ID)
    ).toBe("");
  });
});


describe("quién ve el botón de borrar", () => {
  const coordinador = { id: "co-gl", role: "coordinator" as const };
  const autora = { id: "cat-1", role: "catechist" as const };
  const otro = { id: "cat-2", role: "catechist" as const };

  it("dice lo mismo que antes", () => {
    for (const usuario of [coordinador, autora, otro]) {
      expect(puedeBorrar(FILA, usuario)).toBe(comoPuedeBorrarViejo(FILA, usuario));
    }
  });

  it("el coordinador cualquiera, el autor la suya, y nadie más", () => {
    expect(puedeBorrar(FILA, coordinador)).toBe(true);
    expect(puedeBorrar(FILA, autora)).toBe(true);
    expect(puedeBorrar(FILA, otro)).toBe(false);
  });
});

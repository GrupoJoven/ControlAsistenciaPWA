/**
 * El mapeo del equipo, comprobado contra lo que había.
 *
 * Las funciones `como*` son copias **literales** de lo que hacía cada sitio
 * antes de que `profiles` tuviera un módulo. No están aquí de adorno: la
 * prueba es que el mapeo nuevo da lo mismo que ellas, y donde no da lo mismo
 * está dicho por qué y cuál gana.
 *
 * Cada prueba de aquí se ha comprobado mutando el mapeo: si `filaAPerfil`
 * deja de recortar la fecha, si `cuerpoDeAlta` cambia `|| null` por `?? null`,
 * o si `perfilParaMonitor` se salta un caso, alguna de estas falla.
 */

import { describe, expect, it } from "vitest";
import type { Stage } from "../utils/stages";
import type { User, UserRole } from "../../types";
import {
  COLUMNAS,
  COLUMNAS_DE_BUSQUEDA,
  cambiosDePerfil,
  cuerpoDeAlta,
  enMayusculas,
  etapaAlQuitarCoordinacion,
  filaAPerfil,
  perfilParaMonitor,
  rutaDeFoto,
  type FilaDePerfil,
} from "./equipoMapeo";


// ---------------------------------------------------------------------------
// Lo que había
// ---------------------------------------------------------------------------

/** La URL firmada, que en una prueba no se puede pedir. */
const FIRMADA = "https://media/firmada";

/** App.tsx, el arranque (`boot`). Sin `email` en el select, sin historial. */
const comoArranque = (profile: any, correoDeSesion: string | undefined): User =>
  ({
    id: profile.id,
    name: profile.name ?? "",
    email: correoDeSesion ?? "",
    role: profile.role,
    stage: (profile.stage as Stage | null) ?? null,
    birthDate: profile.birth_date ? String(profile.birth_date) : "",
    photo: FIRMADA,
  }) as User;

/** App.tsx, `handleLogin`. Igual, con el correo escrito como respaldo. */
const comoLogin = (
  profile: any,
  correoDeAuth: string | undefined,
  correoEscrito: string
): User =>
  ({
    id: profile.id,
    name: profile.name ?? "",
    email: correoDeAuth ?? correoEscrito,
    role: profile.role,
    stage: (profile.stage as Stage | null) ?? null,
    birthDate: profile.birth_date ? String(profile.birth_date) : "",
    photo: FIRMADA,
  }) as User;

/** loaders.ts, `loadProfiles`. Con `email` de la fila, recorte e historial. */
const comoLoadProfiles = (profile: any): User => ({
  id: profile.id,
  name: profile.name ?? "",
  email: profile.email ?? "",
  role: profile.role,
  stage: (profile.stage as Stage | null) ?? null,
  birthDate: profile.birth_date ? String(profile.birth_date).slice(0, 10) : "",
  photo: FIRMADA,
  attendanceHistory: [],
});

/** App.tsx, `updateUser`. */
const comoUpdateUser = (updatedUser: User) => {
  const birth = updatedUser.birthDate?.slice(0, 10) || null;

  return { name: updatedUser.name, birth_date: birth };
};

/** App.tsx, `addUser`. Ojo al `?? null` de la fecha. */
const comoAddUser = (input: {
  name: string;
  email: string;
  password: string;
  birthDate?: string;
  groupIds: string[];
}) => ({
  email: input.email,
  password: input.password,
  name: input.name,
  birth_date: input.birthDate ?? null,
  group_ids: input.groupIds ?? [],
});

/** App.tsx, `promoteMonitorToUser`. */
const comoPromote = (
  email: string,
  password: string,
  monitor: { name: string; birthDate?: string; stage: Stage }
) => ({
  email,
  password,
  name: monitor.name,
  birth_date: monitor.birthDate || null,
  group_ids: [],
  stage: monitor.stage,
});

/** App.tsx, `createStageCoordinator`. */
const comoCreateCoordinator = (input: {
  name: string;
  email: string;
  password: string;
  birthDate?: string;
  stage: Stage;
}) => ({
  email: input.email,
  password: input.password,
  name: input.name,
  birth_date: input.birthDate || null,
  role: "coordinator",
  stage: input.stage,
  group_ids: [],
});

// ---------------------------------------------------------------------------
// Datos
// ---------------------------------------------------------------------------

const FILA: FilaDePerfil = {
  id: "pf-1",
  name: "ANA GARCÍA",
  email: "ana@parroquia.es",
  role: "catechist" as UserRole,
  stage: "confirmation",
  birth_date: "1990-04-17",
  photo_path: "profiles/pf-1/avatar.jpg",
};

const conFoto = (user: User): User => ({ ...user, photo: FIRMADA });


describe("la fila del perfil", () => {
  it("da lo mismo que `loadProfiles`", () => {
    expect(conFoto(filaAPerfil(FILA))).toEqual(comoLoadProfiles(FILA));
  });

  it("da lo mismo que el arranque, con el correo de la sesión", () => {
    const viejo = comoArranque(FILA, "ana@auth.es");
    const nuevo = conFoto(filaAPerfil(FILA, "ana@auth.es"));

    expect(nuevo.email).toBe("ana@auth.es");
    expect(nuevo.email).toBe(viejo.email);

    // Lo único en que se separan: el arranque no ponía historial.
    expect(viejo.attendanceHistory).toBeUndefined();
    expect(nuevo.attendanceHistory).toEqual([]);
    expect({ ...nuevo, attendanceHistory: undefined }).toEqual({
      ...viejo,
      attendanceHistory: undefined,
    });
  });

  it("da lo mismo que el login, que caía en el correo escrito", () => {
    // `data.user?.email` puede venir vacío: el login caía entonces en el
    // correo que se tecleó, y ahora eso se resuelve antes de llamar.
    const deAuth: string | undefined = undefined;
    const escrito = "escrito@parroquia.es";

    const viejo = comoLogin(FILA, deAuth, escrito);
    const nuevo = conFoto(filaAPerfil(FILA, deAuth ?? escrito));

    expect(nuevo.email).toBe(viejo.email);
    expect(nuevo.email).toBe(escrito);
  });

  it("el correo de la sesión gana al de la fila", () => {
    expect(filaAPerfil(FILA, "otro@auth.es").email).toBe("otro@auth.es");
    expect(filaAPerfil(FILA).email).toBe("ana@parroquia.es");
  });

  it("sin correo por ningún lado, cadena vacía", () => {
    expect(filaAPerfil({ id: "pf-9" }).email).toBe("");
  });

  it("recorta la fecha, que en una columna `date` ya viene recortada", () => {
    expect(filaAPerfil(FILA).birthDate).toBe("1990-04-17");

    // El arranque no recortaba. Con lo que manda Postgres da igual...
    expect(comoArranque(FILA, "x").birthDate).toBe("1990-04-17");

    // ...y con una marca de tiempo, que es lo que no puede llegar de una
    // columna `date`, el recorte es lo que hacía la lista del equipo.
    const conHora = { ...FILA, birth_date: "1990-04-17T00:00:00+02:00" };
    expect(filaAPerfil(conHora).birthDate).toBe("1990-04-17");
    expect(comoLoadProfiles(conHora).birthDate).toBe("1990-04-17");
  });

  it("sin fecha de nacimiento, cadena vacía", () => {
    expect(filaAPerfil({ ...FILA, birth_date: null }).birthDate).toBe("");
  });

  it("sin etapa, null", () => {
    expect(filaAPerfil({ ...FILA, stage: null }).stage).toBeNull();
  });

  it("sin nombre, cadena vacía", () => {
    expect(filaAPerfil({ ...FILA, name: null }).name).toBe("");
  });

  it("la foto la firma otro, aquí sale vacía y la ruta aparte", () => {
    expect(filaAPerfil(FILA).photo).toBe("");
    expect(rutaDeFoto(FILA)).toBe("profiles/pf-1/avatar.jpg");
    expect(rutaDeFoto({ id: "pf-9" })).toBeNull();
  });

  it("las columnas son las que lee el mapeo", () => {
    // Si se añade una al select sin mapearla, o al revés, esto lo dice.
    const columnas = COLUMNAS.split(",").map((c) => c.trim());

    expect(columnas).toEqual([
      "id",
      "name",
      "email",
      "role",
      "stage",
      "birth_date",
      "photo_path",
    ]);

    expect(COLUMNAS_DE_BUSQUEDA.split(",").map((c) => c.trim())).toEqual([
      "id",
      "name",
      "role",
      "stage",
    ]);
  });
});


describe("el nombre en mayúsculas", () => {
  it("es lo que va a dejar el trigger", () => {
    expect(enMayusculas("Ana García")).toBe("ANA GARCÍA");
  });

  it("no toca lo que ya está en mayúsculas", () => {
    expect(enMayusculas("ANA GARCÍA")).toBe("ANA GARCÍA");
  });
});


describe("lo que se escribe en la fila", () => {
  it("da lo mismo que `updateUser`", () => {
    const user = { ...filaAPerfil(FILA), name: "ANA G." };

    expect(cambiosDePerfil(user)).toEqual(comoUpdateUser(user as User));
  });

  it("solo el nombre y la fecha: ni papel, ni etapa, ni foto", () => {
    const fila = cambiosDePerfil(filaAPerfil(FILA));

    expect(Object.keys(fila).sort()).toEqual(["birth_date", "name"]);
  });

  it("la fecha vacía se guarda como null, no como cadena vacía", () => {
    expect(cambiosDePerfil({ name: "ANA", birthDate: "" }).birth_date).toBeNull();
    expect(
      cambiosDePerfil({ name: "ANA", birthDate: undefined }).birth_date
    ).toBeNull();
  });
});


describe("el cuerpo de create-catechist", () => {
  /** Lo que sale por el cable: `JSON.stringify` quita los `undefined`. */
  const enElCable = (cuerpo: unknown) => JSON.parse(JSON.stringify(cuerpo));

  it("da lo mismo que `addUser`", () => {
    const input = {
      name: "Ana García",
      email: "ana@parroquia.es",
      password: "secreta8",
      birthDate: undefined,
      groupIds: ["gr-1", "gr-2"],
    };

    expect(
      enElCable(
        cuerpoDeAlta({
          email: input.email,
          password: input.password,
          name: input.name,
          birthDate: input.birthDate,
          groupIds: input.groupIds,
        })
      )
    ).toEqual(enElCable(comoAddUser(input)));
  });

  it("da lo mismo que el alta del usuario de un monitor", () => {
    const monitor = {
      name: "LUIS PÉREZ",
      birthDate: "1985-02-01",
      stage: "communion" as Stage,
    };

    expect(
      enElCable(
        cuerpoDeAlta({
          email: "luis@parroquia.es",
          password: "secreta8",
          name: monitor.name,
          birthDate: monitor.birthDate,
          stage: monitor.stage,
        })
      )
    ).toEqual(
      enElCable(comoPromote("luis@parroquia.es", "secreta8", monitor))
    );
  });

  it("da lo mismo que el alta de un coordinador", () => {
    const input = {
      name: "Marta Ruiz",
      email: "marta@parroquia.es",
      password: "secreta8",
      birthDate: "1979-11-30",
      stage: "postcommunion" as Stage,
    };

    expect(
      enElCable(
        cuerpoDeAlta({
          email: input.email,
          password: input.password,
          name: input.name,
          birthDate: input.birthDate,
          role: "coordinator",
          stage: input.stage,
          groupIds: [],
        })
      )
    ).toEqual(enElCable(comoCreateCoordinator(input)));
  });

  it("sin papel ni etapa, esas claves no salen al cable", () => {
    const cuerpo = enElCable(
      cuerpoDeAlta({ email: "a@b.es", password: "secreta8", name: "ANA" })
    );

    expect(cuerpo).not.toHaveProperty("role");
    expect(cuerpo).not.toHaveProperty("stage");
    expect(cuerpo.group_ids).toEqual([]);
  });

  it("la fecha vacía va como null: la divergencia que no podía llegar", () => {
    // `addUser` hacía `?? null`, que deja pasar la cadena vacía; los otros dos
    // `|| null`. El formulario manda `birthDate || undefined`, así que "" no
    // llegaba. Gana el que no puede colar "" en una columna `date`.
    expect(cuerpoDeAlta({ email: "a@b.es", password: "p", name: "N", birthDate: "" }).birth_date).toBeNull();
    expect(comoAddUser({ name: "N", email: "a@b.es", password: "p", birthDate: "", groupIds: [] }).birth_date).toBe("");
  });

  it("la lista de grupos se copia, no se comparte", () => {
    const grupos = ["gr-1"];
    const cuerpo = cuerpoDeAlta({
      email: "a@b.es",
      password: "p",
      name: "N",
      groupIds: grupos,
    });

    grupos.push("gr-2");

    expect(cuerpo.group_ids).toEqual(["gr-1"]);
  });
});


describe("reutilizar el perfil de un monitor", () => {
  const ETAPA: Stage = "communion";

  it("sin perfil con ese correo, se crea uno", () => {
    expect(perfilParaMonitor(null, ETAPA, [], "luis@parroquia.es")).toEqual({
      clase: "libre",
    });

    expect(perfilParaMonitor(undefined, ETAPA, [], "luis@parroquia.es")).toEqual({
      clase: "libre",
    });
  });

  it("si ese perfil ya es de otro monitor, no se toca", () => {
    const existente: FilaDePerfil = { id: "pf-7", name: "LUIS", stage: ETAPA };

    expect(
      perfilParaMonitor(existente, ETAPA, ["pf-7"], "luis@parroquia.es")
    ).toEqual({ clase: "de-otro-monitor" });
  });

  it("de otro monitor gana a la etapa: primero se mira de quién es", () => {
    // Un perfil de otra etapa Y de otro monitor da "de-otro-monitor", que es
    // el aviso que se daba antes. El orden de las dos comprobaciones importa.
    const existente: FilaDePerfil = {
      id: "pf-7",
      name: "LUIS",
      stage: "postcommunion",
    };

    expect(
      perfilParaMonitor(existente, ETAPA, ["pf-7"], "luis@parroquia.es")
    ).toEqual({ clase: "de-otro-monitor" });
  });

  it("si es de otra etapa, se avisa con su nombre", () => {
    const existente: FilaDePerfil = {
      id: "pf-8",
      name: "MARTA",
      stage: "postcommunion",
    };

    expect(
      perfilParaMonitor(existente, ETAPA, [], "marta@parroquia.es")
    ).toEqual({ clase: "de-otra-etapa", nombre: "MARTA" });
  });

  it("sin nombre, el aviso usa el correo", () => {
    const existente: FilaDePerfil = { id: "pf-8", name: "", stage: null };

    expect(
      perfilParaMonitor(existente, ETAPA, [], "marta@parroquia.es")
    ).toEqual({ clase: "de-otra-etapa", nombre: "marta@parroquia.es" });
  });

  it("misma etapa y de nadie: se reutiliza", () => {
    const existente: FilaDePerfil = { id: "pf-9", name: "LUIS", stage: ETAPA };

    expect(
      perfilParaMonitor(existente, ETAPA, ["pf-1", "pf-2"], "luis@parroquia.es")
    ).toEqual({ clase: "reutilizable", id: "pf-9" });
  });

  it("los monitores sin perfil no estorban la comparación", () => {
    const existente: FilaDePerfil = { id: "pf-9", name: "LUIS", stage: ETAPA };

    expect(
      perfilParaMonitor(existente, ETAPA, [null, undefined], "luis@parroquia.es")
    ).toEqual({ clase: "reutilizable", id: "pf-9" });
  });
});


// ---------------------------------------------------------------------------
// Quitar la coordinación
// ---------------------------------------------------------------------------

describe("etapaAlQuitarCoordinacion", () => {
  it("con grupos vuelve a la etapa de sus grupos: se le quita la que coordinaba", () => {
    // La catequista de preconfirmación nombrada coordinadora de comunión:
    // con 'communion' dejaba de salir al pasar lista a los catequistas.
    expect(etapaAlQuitarCoordinacion("communion", true)).toBeNull();
    expect(etapaAlQuitarCoordinacion("confirmation", true)).toBeNull();
  });

  it("sin grupos conserva la etapa, que es lo único que dice de dónde es", () => {
    expect(etapaAlQuitarCoordinacion("communion", false)).toBe("communion");
    expect(etapaAlQuitarCoordinacion("postcommunion", false)).toBe("postcommunion");
    expect(etapaAlQuitarCoordinacion("preconfirmation", false)).toBe("preconfirmation");
  });
});

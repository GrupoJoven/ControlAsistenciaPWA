import { describe, expect, it } from "vitest";
import {
  NAVIGATION_SECTIONS,
  canSeeView,
  getNavigationSections,
  getQuickAccess,
  usaGrupoActivo,
  vistaInicial,
} from "./navigation";
import { TODAS_LAS_VISTAS } from "../types/app";
import type { View } from "../types/app";
import type { Stage } from "../utils/stages";
import type { User, UserRole } from "../../types";

/**
 * Qué pantallas ve cada perfil. La tabla es la regla: si un cambio la mueve,
 * la prueba lo dice y hay que decidir a conciencia si esa es la regla nueva.
 *
 * Se escribió antes de poner la puerta única en el render de App.tsx,
 * precisamente para poder demostrar que ese cambio no movía quién ve qué.
 */

const perfil = (role: UserRole, stage?: Stage | null): User => ({
  id: `id-${role}-${stage ?? "sin-etapa"}`,
  name: "Perfil de prueba",
  email: "prueba@example.org",
  role,
  stage,
});

const GENERAL: View[] = ["dashboard", "school-calendar", "drive"];
const MI_GRUPO: View[] = [
  "attendance",
  "history",
  "students",
  "services",
  "incidents",
];
const COORDINACION: View[] = [
  "coordinator-groups",
  "catechists",
  "catechist-attendance",
  "family-contact",
  "family-inbox",
  "group-history",
  "coordinator-edit-groups",
  "class-days",
  "agenda",
];
const SUPERCOORDINACION: View[] = [
  "super-inbox-communion",
  "super-inbox-postcommunion",
  "super-inbox-preconfirmation",
  "super-inbox-confirmation",
  "super-inbox-camino-preconfirmation",
  "super-inbox-camino-confirmation",
  "super-coordinators",
];
const CUENTA: View[] = ["account", "my-account"];

/** Lo que de la coordinación le queda a un coordinador de comunión o postcomunión. */
const COORDINACION_DE_MONITORES: View[] = [
  "catechists",
  "catechist-attendance",
  "family-inbox",
  "class-days",
  "agenda",
];

/** Al coordinador de camino le falta editar los grupos y gestionar el calendario. */
const COORDINACION_DE_CAMINO = COORDINACION.filter(
  (vista) => vista !== "coordinator-edit-groups" && vista !== "class-days"
);

const CASOS: { nombre: string; usuario: User; vistas: View[] }[] = [
  {
    nombre: "catequista",
    usuario: perfil("catechist"),
    vistas: [...GENERAL, ...MI_GRUPO, "reports", ...CUENTA],
  },
  {
    nombre: "coordinador de preconfirmación",
    usuario: perfil("coordinator", "preconfirmation"),
    vistas: [...GENERAL, ...MI_GRUPO, ...COORDINACION, "reports", ...CUENTA],
  },
  {
    nombre: "coordinador de confirmación",
    usuario: perfil("coordinator", "confirmation"),
    vistas: [...GENERAL, ...MI_GRUPO, ...COORDINACION, "reports", ...CUENTA],
  },
  {
    nombre: "coordinador de camino de preconfirmación",
    usuario: perfil("camino", "preconfirmation"),
    vistas: [...GENERAL, ...MI_GRUPO, ...COORDINACION_DE_CAMINO, "reports", ...CUENTA],
  },
  {
    nombre: "coordinador de camino de confirmación",
    usuario: perfil("camino", "confirmation"),
    vistas: [...GENERAL, ...MI_GRUPO, ...COORDINACION_DE_CAMINO, "reports", ...CUENTA],
  },
  {
    // Sin "Mi Grupo", sin informes y sin lo de la coordinación que va de niños:
    // comunión y postcomunión no tienen grupos ni catecúmenos en la app.
    nombre: "coordinador de comunión",
    usuario: perfil("coordinator", "communion"),
    vistas: [...GENERAL, ...COORDINACION_DE_MONITORES, ...CUENTA],
  },
  {
    nombre: "coordinador de postcomunión",
    usuario: perfil("coordinator", "postcommunion"),
    vistas: [...GENERAL, ...COORDINACION_DE_MONITORES, ...CUENTA],
  },
  {
    // El coordinador general no tiene etapa: lo lleva todo.
    nombre: "coordinador general",
    usuario: perfil("coordinator", null),
    vistas: [
      ...GENERAL,
      ...MI_GRUPO,
      ...COORDINACION,
      ...SUPERCOORDINACION,
      "reports",
      ...CUENTA,
    ],
  },
  {
    // Representable aunque sea raro: un catequista con etapa de monitores. No
    // es coordinador, así que de la coordinación no ve nada, y la etapa le
    // quita además "Mi Grupo" y los informes.
    nombre: "catequista con etapa de monitores",
    usuario: perfil("catechist", "communion"),
    vistas: [...GENERAL, ...CUENTA],
  },
];

const vistasDelMenu = (usuario: User): View[] =>
  getNavigationSections(usuario).flatMap((seccion) =>
    seccion.items.map((item) => item.view)
  );

describe("qué pantallas ve cada perfil", () => {
  for (const { nombre, usuario, vistas } of CASOS) {
    it(`el menú de un ${nombre} tiene exactamente sus pantallas`, () => {
      expect([...vistasDelMenu(usuario)].sort()).toEqual([...vistas].sort());
    });

    it(`canSeeView responde lo mismo que el menú para un ${nombre}`, () => {
      const permitidas = new Set<View>(vistas);
      const respuesta = TODAS_LAS_VISTAS.filter((vista) =>
        canSeeView(usuario, vista)
      );

      expect([...respuesta].sort()).toEqual([...permitidas].sort());
    });
  }
});

/**
 * Esto es una prueba y no un chequeo de tipos a propósito, y conviene no
 * "arreglarlo": `tsc --noEmit` no está en el build y tiene 168 errores
 * previos, así que un error de tipos aquí no lo vería nadie. `npm test` sí
 * corre.
 */
describe("ninguna pantalla se queda sin regla", () => {
  const declaradas = NAVIGATION_SECTIONS.flatMap((seccion) =>
    seccion.items.map((item) => item.view)
  );

  it("cada vista de TODAS_LAS_VISTAS está declarada en el menú", () => {
    const sinRegla = TODAS_LAS_VISTAS.filter(
      (vista) => !declaradas.includes(vista)
    );

    expect(sinRegla).toEqual([]);
  });

  it("ninguna vista está declarada dos veces", () => {
    const repetidas = declaradas.filter(
      (vista, i) => declaradas.indexOf(vista) !== i
    );

    expect(repetidas).toEqual([]);
  });

  it("el menú no declara vistas que no existen", () => {
    const inventadas = declaradas.filter(
      (vista) => !(TODAS_LAS_VISTAS as readonly string[]).includes(vista)
    );

    expect(inventadas).toEqual([]);
  });
});

describe("el nombre de las pantallas para los monitores", () => {
  const etiquetas = (usuario: User): Record<string, string> =>
    Object.fromEntries(
      getNavigationSections(usuario).flatMap((seccion) =>
        seccion.items.map((item) => [item.view, item.label])
      )
    );

  it("un coordinador de comunión gestiona monitores, no catequistas", () => {
    const suyas = etiquetas(perfil("coordinator", "communion"));

    expect(suyas["catechists"]).toBe("Registro Monitores");
    expect(suyas["catechist-attendance"]).toBe("Asistencia Monitores");
    expect(suyas["school-calendar"]).toBe("Calendario de actividades");
    expect(suyas["class-days"]).toBe("Gestión de actividades");
    expect(suyas["agenda"]).toBe("Gestión de Reuniones");
  });

  it("a un coordinador de catequesis se le llaman como siempre", () => {
    const suyas = etiquetas(perfil("coordinator", "preconfirmation"));

    expect(suyas["catechists"]).toBe("Registro Catequistas");
    expect(suyas["school-calendar"]).toBe("Calendario escolar");
  });
});

describe("la pantalla de entrada", () => {
  for (const { nombre, usuario } of CASOS) {
    it(`la de un ${nombre} es una que puede ver`, () => {
      expect(canSeeView(usuario, vistaInicial(usuario))).toBe(true);
    });
  }

  it("hoy es el resumen para todos, que es lo que había a pelo en App.tsx", () => {
    for (const { usuario } of CASOS) {
      expect(vistaInicial(usuario)).toBe("dashboard");
    }
  });
});

describe("los accesos rápidos del móvil", () => {
  const vistas = (usuario: User, tieneGrupo: boolean) =>
    getQuickAccess(usuario, tieneGrupo).map((acceso) => acceso.view);

  it("quien lleva un grupo tiene a mano las pantallas de su grupo", () => {
    const esperadas = ["dashboard", "attendance", "students", "incidents"];

    expect(vistas(perfil("catechist"), true)).toEqual(esperadas);
    expect(vistas(perfil("coordinator", "confirmation"), true)).toEqual(esperadas);
  });

  it("un coordinador sin grupo tiene las de coordinación, que las otras le salen vacías", () => {
    const esperadas = ["dashboard", "coordinator-groups", "catechist-attendance", "incidents"];

    expect(vistas(perfil("coordinator"), false)).toEqual(esperadas);
    expect(vistas(perfil("camino", "confirmation"), false)).toEqual(esperadas);
  });

  it("nunca ofrece una pantalla que el usuario no puede abrir", () => {
    for (const { usuario } of CASOS) {
      for (const tieneGrupo of [true, false]) {
        for (const vista of vistas(usuario, tieneGrupo)) {
          expect(canSeeView(usuario, vista)).toBe(true);
        }
      }
    }
  });
});

describe("dónde se elige el grupo activo", () => {
  it("en las pantallas del grupo y en los informes, no en el resumen", () => {
    expect(usaGrupoActivo("attendance")).toBe(true);
    expect(usaGrupoActivo("reports")).toBe(true);
    expect(usaGrupoActivo("dashboard")).toBe(false);
    expect(usaGrupoActivo("agenda")).toBe(false);
  });
});

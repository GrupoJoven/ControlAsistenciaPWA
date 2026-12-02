/**
 * Una tabla, un dueño.
 *
 * El censo (`381d983`) y los que vinieron detrás dejaron cada uno sus tablas
 * con un solo módulo que las toca. Eso lo comprobaba a mano con `grep`, y una
 * comprobación a mano no se repite sola: al siguiente que añada un
 * `supabase.from("students")` en un componente no se lo va a decir nadie.
 *
 * Un chequeo de tipos no sirve de puerta en este proyecto: `tsc --noEmit` no
 * está en el build y arrastra 169 errores previos, así que un error más no lo
 * vería nadie. `npm test` sí corre.
 *
 * ## Qué afirma esto exactamente
 *
 * No "cada tabla la toca un solo módulo", que es lo que parece. Afirma cuatro
 * cosas concretas, y las cuatro salieron de encontrarle un agujero a la
 * anterior mientras se usaba:
 *
 * 1. Ningún fichero que no sea el dueño llama a `.from("<tabla>")` con el
 *    nombre entre comillas.
 * 2. Ninguno llama a `.rpc("<nombre>")` de una RPC que escriba una tabla con
 *    dueño. (Salió con los grupos: `create_group_with_students` escribe tres
 *    tablas desde SQL y a la regla 1 le pasaba por delante.)
 * 3. Ninguno llama a `.from(algo)` con el nombre en una variable, salvo los
 *    módulos que son dueños de tablas y `paginado.ts`. (Salió con los
 *    calendarios: `toggleCalendarDay` elegía la tabla con un ternario, así
 *    que `class_days` no aparecía entrecomillado en ningún sitio del cliente
 *    y las reglas 1 y 2 no lo veían.)
 * 4. Ninguno invoca una edge function que escriba una tabla con dueño. (Salió
 *    con el equipo: `create-catechist` y `delete-user` escriben `profiles` con
 *    la clave de servicio, y eso no se ve desde el cliente de ninguna de las
 *    tres maneras anteriores.)
 *
 * Lo que sigue sin ver: una tabla que no esté en el mapa, porque su entidad
 * todavía no tiene módulo. No es una lista de todo, es una lista de lo que ya
 * tiene dueño, y **las que faltan añaden su línea aquí** cuando les toque
 * (ver docs/adr/0002).
 *
 * Esto mira el CLIENTE. Las edge functions (`supabase/functions/`) corren en
 * otro runtime con la clave de servicio y no pueden importar estos módulos,
 * así que tienen sus propias consultas y quedan fuera a propósito.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = process.cwd();

/** Tabla -> el único fichero del cliente que puede llamar a `.from()` sobre ella. */
const DUENOS: Record<string, string> = {
  students: "src/app/censo.ts",
  student_attendance: "src/app/libroDeAsistencia.ts",
  catechist_attendance: "src/app/libroDeAsistencia.ts",
  catechist_attendance_events: "src/app/libroDeAsistencia.ts",
  monitor_attendance: "src/app/libroDeAsistencia.ts",
  monitor_attendance_events: "src/app/libroDeAsistencia.ts",
  groups: "src/app/grupos.ts",
  group_catechist: "src/app/grupos.ts",
  class_days: "src/app/calendarios.ts",
  monitor_activity_days: "src/app/calendarios.ts",
  monitors: "src/app/monitores.ts",
  parish_events: "src/app/agenda.ts",
  parish_event_invitees: "src/app/agenda.ts",
  profiles: "src/app/equipo.ts",
  mass_services: "src/app/serviciosDeMisa.ts",
  incidents: "src/app/incidencias.ts",
};

/**
 * Los módulos que pueden llamar a `.from()` con el nombre de la tabla en una
 * variable. Son los dueños, porque el nombre les sale de su propio
 * descriptor, y `paginado.ts`, que es infraestructura: recibe la tabla como
 * argumento y no sabe de ninguna.
 *
 * Cualquier otro sitio que lo haga se está escapando de las dos reglas de
 * arriba, que es lo que hacía `toggleCalendarDay`.
 */
const PUEDEN_USAR_VARIABLE = [
  "src/app/paginado.ts",
  "src/app/libroDeAsistencia.ts",
  "src/app/calendarios.ts",
];

/**
 * RPC -> el único fichero del cliente que puede llamarla.
 *
 * Esto es el agujero que tenía la primera versión de esta prueba, y que salió
 * al dar su módulo a los grupos: mirar las llamadas a `.from()` no ve una RPC
 * que escriba la misma tabla desde SQL. `create_group_with_students` escribe
 * `groups`, `group_catechist` **y `students`** en una transacción, que es por
 * lo que está en SQL y no aquí; lo que se puede vigilar es desde dónde se
 * llama.
 */
const DUENOS_DE_RPC: Record<string, string> = {
  create_group_with_students: "src/app/grupos.ts",
};

/**
 * Edge function -> el único fichero del cliente que puede invocarla.
 *
 * Es el mismo agujero que el de las RPC, con otra puerta: una edge function
 * corre con la clave de servicio y escribe la tabla sin pasar por `.from()`
 * en el cliente, así que las tres reglas de arriba no la ven.
 *
 * `create-catechist` y `delete-user` escriben `profiles` (comprobado: son las
 * dos únicas de las veintiuna que lo hacen). `reset-password` no la escribe
 * -- cambia la contraseña en `auth.users` y solo lee `profiles` para el
 * permiso --, pero es la misma operación sobre la misma persona y comparte la
 * rutina de leerle el error a la respuesta, así que se vigila igual.
 *
 * `send-push-notifications` está por el otro motivo. No escribe ninguna tabla
 * con dueño -- lo que toca es `push_subscriptions`, que no lo tiene --, pero
 * tenía cinco llamadas en dos ficheros que no se conocían, cada una montando
 * el cuerpo y leyendo el error a su manera. Lo que esta regla vigila aquí no
 * es una tabla: es que el cuerpo del push y la lectura de su error no vuelvan
 * a escribirse dos veces.
 *
 * Las demás funciones no están aquí a propósito: las de Drive y los correos
 * no escriben ninguna tabla con dueño y se llaman desde un solo sitio, y
 * `promote-academic-year` y `generate-monthly-report` leen `profiles` pero no
 * la tocan.
 */
const DUENOS_DE_FUNCION: Record<string, string> = {
  "create-catechist": "src/app/equipo.ts",
  "delete-user": "src/app/equipo.ts",
  "reset-password": "src/app/equipo.ts",
  "send-push-notifications": "src/app/avisos.ts",
};

/**
 * Las tablas cuyo nombre, además, no debe aparecer ni escrito en ningún otro
 * sitio del cliente. No están todas: "students" es también el nombre de una
 * vista de la app, de un tipo de informe y de una clave de la caché offline,
 * así que su nombre entrecomillado aparece por todas partes sin tocar la tabla.
 */
const NOMBRES_RESERVADOS = [
  "student_attendance",
  "catechist_attendance",
  "catechist_attendance_events",
  "monitor_attendance",
  "monitor_attendance_events",
];

/** Donde el nombre de una tabla puede estar escrito aunque no sea el dueño. */
const DESCRIPTORES = [
  "src/app/libroDeAsistenciaMapeo.ts",
  "src/app/gruposMapeo.ts",
  "src/app/agendaMapeo.ts",
  "src/app/equipoMapeo.ts",
  "src/app/serviciosDeMisaMapeo.ts",
];

const ficherosDelCliente = (): string[] => {
  const encontrados: string[] = [];

  const recorrer = (directorio: string) => {
    for (const entrada of readdirSync(directorio)) {
      if (entrada === "node_modules" || entrada === "dist") continue;

      const completa = join(directorio, entrada);

      if (statSync(completa).isDirectory()) {
        recorrer(completa);
        continue;
      }

      if (!/\.tsx?$/.test(entrada)) continue;
      if (/\.test\.tsx?$/.test(entrada)) continue;

      encontrados.push(relative(RAIZ, completa).split(sep).join("/"));
    }
  };

  recorrer(join(RAIZ, "src"));
  recorrer(join(RAIZ, "components"));
  encontrados.push("App.tsx");

  return encontrados;
};

const FICHEROS = ficherosDelCliente();

const leer = (ruta: string): string =>
  readFileSync(join(RAIZ, ruta), "utf8");


describe("una tabla, un dueño", () => {
  it("encuentra los ficheros del cliente", () => {
    // Si el recorrido se rompiera, todo lo de abajo pasaría por vacío.
    expect(FICHEROS.length).toBeGreaterThan(30);
    expect(FICHEROS).toContain("App.tsx");
    expect(FICHEROS).toContain("src/app/libroDeAsistencia.ts");
    expect(FICHEROS).toContain("components/CatechistManager.tsx");
  });

  it("solo el dueño llama a .from() sobre su tabla", () => {
    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      const codigo = leer(fichero);

      for (const [tabla, dueno] of Object.entries(DUENOS)) {
        if (fichero === dueno) continue;
        if (codigo.includes(`.from("${tabla}")`)) {
          intrusos.push(`${fichero} toca ${tabla} (es de ${dueno})`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });

  it("nadie elige la tabla con una variable, salvo los dueños", () => {
    // `.from(` seguido de algo que no es una comilla ni un paréntesis: o es un
    // identificador, o es una propiedad (`lista.tabla`). `Array.from(...)` no
    // cuenta, porque lo que se busca es `.from(` sobre un cliente de Supabase;
    // se descarta por el nombre.
    const CON_VARIABLE = /(?<!Array)\.from\(\s*[A-Za-z_$]/;

    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      if (PUEDEN_USAR_VARIABLE.includes(fichero)) continue;

      for (const linea of leer(fichero).split("\n")) {
        if (CON_VARIABLE.test(linea) && !linea.includes("Array.from")) {
          intrusos.push(`${fichero}: ${linea.trim()}`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });

  it("solo el dueño llama a la RPC que escribe su tabla", () => {
    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      const codigo = leer(fichero);

      for (const [rpc, dueno] of Object.entries(DUENOS_DE_RPC)) {
        if (fichero === dueno) continue;
        if (codigo.includes(`.rpc("${rpc}"`) || codigo.includes(`.rpc('${rpc}'`)) {
          intrusos.push(`${fichero} llama a ${rpc} (es de ${dueno})`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });

  it("solo el dueño invoca la edge function que escribe su tabla", () => {
    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      const codigo = leer(fichero);

      for (const [funcion, dueno] of Object.entries(DUENOS_DE_FUNCION)) {
        if (fichero === dueno) continue;
        if (
          codigo.includes(`invoke("${funcion}"`) ||
          codigo.includes(`invoke('${funcion}'`)
        ) {
          intrusos.push(`${fichero} invoca ${funcion} (es de ${dueno})`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });

  it("los tres tipos de servicio solo están escritos en su mapeo", () => {
    // `type ServiceType = "B" | "L" | "P"` estaba declarado dos veces, y la
    // tabla de los tres con sus colores otras dos. Los colores se quedan en
    // las pantallas; la lista y su orden son del dominio y viven en un sitio.
    //
    // Esto salta también con un comentario que los repita, y es a propósito:
    // la primera vez que se usó, lo que pilló fue un
    // `// studentId -> Set("B"|"L"|"P")` que ya no decía la verdad.
    const DECLARACION = /"B"\s*\|\s*"L"\s*\|\s*"P"/;

    const intrusos = FICHEROS.filter(
      (fichero) =>
        fichero !== "src/app/serviciosDeMisaMapeo.ts" &&
        DECLARACION.test(leer(fichero))
    );

    expect(intrusos).toEqual([]);
  });

  it("cada dueño toca de verdad su tabla", () => {
    for (const [tabla, dueno] of Object.entries(DUENOS)) {
      const codigo = leer(dueno);

      // Directamente, o a través del descriptor que lleva el nombre.
      const laNombra =
        codigo.includes(`"${tabla}"`) ||
        DESCRIPTORES.some((d) => leer(d).includes(`"${tabla}"`));

      expect(laNombra, `${dueno} ya no nombra ${tabla}`).toBe(true);
    }
  });

  it("el nombre de las tablas de asistencia solo está en el libro", () => {
    const permitidos = new Set([
      "src/app/libroDeAsistencia.ts",
      ...DESCRIPTORES,
    ]);

    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      if (permitidos.has(fichero)) continue;

      const codigo = leer(fichero);

      for (const tabla of NOMBRES_RESERVADOS) {
        if (codigo.includes(`"${tabla}"`) || codigo.includes(`'${tabla}'`)) {
          intrusos.push(`${fichero} nombra ${tabla}`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });

  it("las vistas *_norm no las lee nadie", () => {
    // v_catechist_attendance_norm era el COALESCE en SQL que ahora hace el
    // mapeo, y v_catechist_attendance_events_norm no selecciona event_id, así
    // que nunca sirvió para emparejar una ocasión. Siguen en la base de datos;
    // la app no las lee.
    //
    // Se busca el nombre ENTRECOMILLADO, que es como se consulta: los dos
    // ficheros del libro las nombran en sus comentarios, precisamente para
    // contar esto.
    const VISTAS = [
      "v_catechist_attendance_norm",
      "v_catechist_attendance_events_norm",
    ];

    const intrusos: string[] = [];

    for (const fichero of FICHEROS) {
      const codigo = leer(fichero);

      for (const vista of VISTAS) {
        if (codigo.includes(`"${vista}"`) || codigo.includes(`'${vista}'`)) {
          intrusos.push(`${fichero} lee ${vista}`);
        }
      }
    }

    expect(intrusos).toEqual([]);
  });
});

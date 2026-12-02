<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Control de Asistencia

PWA para la catequesis de la parroquia: pasar lista a los catecúmenos y al
equipo, los grupos y el censo, los calendarios de las cuatro etapas, los
servicios de misa, las incidencias, la agenda parroquial, el contacto con las
familias y el informe mensual que escribe la IA.

Está hecha con React y Vite, y toda la base de datos es Supabase: Postgres con
RLS, más veintiuna edge functions para lo que no puede hacer el navegador.

## Arrancarla en local

**Hace falta:** Node.js y un proyecto de Supabase.

1. `npm install`
2. Un fichero `.env.local` (no se sube: lo tapa el `.gitignore`) con

   ```
   VITE_SUPABASE_URL=...
   VITE_SUPABASE_ANON_KEY=...
   VITE_VAPID_PUBLIC_KEY=...
   ```

   Las dos primeras son obligatorias: sin ellas `src/lib/supabaseClient.ts`
   lanza al importarse y la app no arranca. La tercera solo hace falta para
   suscribirse a los avisos push.

3. `npm run dev`

**La clave de Gemini no va aquí.** Vive como *secret* de la edge function
`generate-monthly-report` y no sale del servidor. Estuvo en el bundle del
navegador a través de un `define` de Vite, que es como cualquiera podía leerla
desde el código fuente de la página; `vite.config.ts` cuenta por qué no se
restaura.

## Los comandos

| | |
|---|---|
| `npm run dev` | servidor de desarrollo en el puerto 3000 |
| `npm test` | las pruebas (vitest) |
| `npm run build` | el bundle de producción |
| `npm run preview` | servir el bundle ya construido |

**No hay CI ni hooks de git**: nada de esto se ejecuta solo, hay que lanzarlo.
Y `tsc --noEmit` tampoco está en el build, y arrastra errores previos, así que
un error de tipos nuevo no lo vería nadie. Lo que sí hay es `npm test`, donde
están también las reglas de estructura y no solo el cálculo: conviene pasarlo
antes de dar algo por hecho.

## Dónde está escrito lo que hay que saber

Antes de cambiar nada, esto ahorra releer el código:

- **[GLOSSARY.md](GLOSSARY.md)** — los términos del dominio tal y como los usa
  el código. Si un nombre nuevo no está ahí, o se añade, o se usa el que ya
  existe.
- **[docs/adr/0001](docs/adr/0001-el-calculo-compartido-vive-en-functions-shared.md)**
  — por qué el cálculo que comparten la app y las edge functions vive en
  `supabase/functions/_shared/` y la app importa de ahí, y no al revés. Y el
  criterio general: **una regla vive donde se aplica**, así que los permisos
  están en la RLS y no en la pantalla.
- **[docs/adr/0002](docs/adr/0002-un-modulo-por-tabla-que-devuelve-resultado.md)**
  — una tabla, un módulo, que devuelve `Resultado` y no avisa por su cuenta.
  Está aplicado a todas, y lo vigila `src/app/duenosDeTablas.test.ts`: si
  alguien pone un `supabase.from("...")` en un componente, o toca una tabla que
  no es suya, las pruebas fallan. Trae también la lista de lo que **no** hay que
  "arreglar", con el motivo de cada cosa.
- **[docs/pruebas-manuales.html](docs/pruebas-manuales.html)** — lo que ninguna
  prueba automática alcanza, en orden de riesgo. Se abre en el navegador y
  guarda lo marcado.
- **`supabase/sql/`** — el esquema, las políticas y los scripts de
  mantenimiento, cada uno con su cabecera contando qué arregla y en qué orden
  se ejecuta.

Hecha a partir de [esta app de AI Studio](https://ai.studio/apps/drive/1_vxXol1PZWpprYjvoeSZc6hG9LyYg-Bt).

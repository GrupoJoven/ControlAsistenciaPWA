# ADR 0001 — El cálculo compartido vive en `supabase/functions/_shared/`

- **Fecha:** 1 de diciembre de 2026
- **Estado:** aceptada y aplicada cuatro veces: `_shared/asistencia.ts`,
  `_shared/curso.ts`, `_shared/informe.ts` y `_shared/fotos.ts`, que la app
  importa desde `src/domain/asistencia.ts`, `src/utils/academicYear.ts`,
  `src/domain/informe.ts` y `src/domain/fotos.ts`. La cuarta es la primera que
  no comparte un cálculo sino **unas rutas**: la carpeta de las fotos de
  alguien, que la app monta para borrarla y la edge function de la promoción
  también

## Contexto

La regla que decide qué cuenta como asistencia —catequesis 0,6, misa 0,4, un
retraso la mitad, un día lectivo sin registro es una ausencia— la necesitan dos
runtimes distintos:

- la app, que la calcula en el navegador con datos que ya tiene en memoria,
  también sin conexión;
- la edge function `generate-monthly-report`, que corre en Deno y la necesita
  para el ranking y el prompt del informe mensual.

Hasta ahora cada uno tenía su propia implementación, sincronizadas a mano con un
comentario (`// El mismo peso que calculateAttendanceWeight en types.ts…`). En
noviembre de 2026 se desincronizaron: el informe daba un 86 % de mínimo donde la
app daba un 43 %, y describía como "medias del 100 % basadas en pocos días
evaluados" a niñas que habían venido tres días de siete. Tres errores a la vez,
los tres por el mismo motivo. `ec932dd` los corrigió **copiando** las constantes
de un lado al otro, así que la duplicación sigue ahí y puede volver a separarse.

La solución es una sola implementación que importen los dos. La pregunta es dónde
ponerla, y la respuesta no es la evidente.

## Decisión

El módulo canónico vive en **`supabase/functions/_shared/asistencia.ts`**, y la
app lo importa desde ahí a través de una reexportación de una línea en
`src/domain/asistencia.ts`. Lo mismo para `_shared/curso.ts` (antes
`src/utils/academicYear.ts`).

Es decir: **la app importa de la carpeta del servidor**, no al revés.

## Por qué no al revés

Lo natural sería tener el módulo en el árbol de la app y que la edge function lo
importara. Eso es exactamente lo que no funciona:

- El PR [supabase/cli#6005](https://github.com/supabase/cli/pull/6005) (agosto de
  2026, en la línea v2.112.0; aquí usamos v2.117.0) ancla los nombres de los
  ficheros que se suben al directorio de trabajo del CLI y hace **fallar antes de
  subir** cualquier ruta que desde ahí contenga `..`. El test espera literalmente
  `failed to read file: open ../packages/shared/src/index.ts: invalid argument`.
- El empaquetado con Docker solo monta `supabase/`, así que un
  `../../../types.ts` tampoco está disponible por esa vía.
- Hay una excepción, `--use-api`, que el
  [changelog de febrero de 2025](https://supabase.com/changelog/33613-deploy-edge-functions-from-cli-without-needing-docker-import-files-outside-of-supabase-directory)
  introdujo para monorepos, pero exige desplegar desde la raíz del repositorio y
  era experimental. Cambia un camino documentado por uno condicional.
- La documentación de Supabase recomienda `supabase/functions/_shared` y no
  afirma en ninguna parte que el directorio de funciones sea la raíz del
  empaquetado.

`_shared` ya estaba probado en este repositorio: `family-mail-accounts.ts`,
`family-mail-outbox.ts`, `family-email-signature.ts` y `family-mail-error.ts`
llevan tiempo compartiéndose entre funciones sin problemas.

## Consecuencias

- `_shared` deja de ser solo del servidor. Lo que se ponga ahí tiene que seguir
  siendo **apto para el navegador**: sin globales de Deno, sin importaciones
  `npm:` ni `jsr:`, sin leer el reloj ni el entorno. Un módulo de puro cálculo lo
  cumple; uno que hable con la base de datos, no — eso se queda en su función.
- Lo que viva ahí viaja en el bundle del cliente.
- Las pruebas van en `src/domain/asistencia.test.ts`, fuera de `supabase/`, para
  que no se suba nada con forma de prueba en el despliegue.
- La reexportación en `src/domain/` existe para que solo un fichero conozca la
  ubicación rara. El código de la app importa una ruta normal.

## Qué no hay que "arreglar"

**Mover el módulo a `src/` rompe el despliegue.** Parece al revés y lo es, pero
es la única ubicación que alcanzan los dos runtimes sin cambiar cómo se despliega.
Si alguien —persona o agente— propone moverlo porque "la app no debería importar
de la carpeta del servidor", la respuesta está arriba: pruébalo con un despliegue
real antes, no solo en local con `supabase functions serve`, que usa otra ruta y
puede comportarse distinto.

La regla de **audiencia** de los eventos no se mete aquí, y es la otra mitad de
esta historia. Esa sí tenía casa canónica —las funciones SQL
`profile_sees_event_row()`, `profile_sees_event()` y `profile_stage_grades()`,
que son las que aplica la RLS—, pero la edge function mantenía además su propia
copia en TypeScript, más débil que la de la app: miraba solo
`counts_for_attendance` y no filtraba por etapa, curso ni lista de invitados.

Ya está resuelto, en el commit siguiente a este: la copia se ha borrado y la
edge function pregunta por `.rpc()`. Como `profile_sees_event_row()` responde
por una pareja (perfil, evento) y el informe las necesita todas,
`supabase/sql/event_audience.sql` añade una función que las devuelve de golpe.
Es el mismo movimiento que ya hacía `send-push-notifications` con
`profile_ids_for_stage()`.

Ese cambio **sí mueve números** —corrige descuentos que no tocaban—, por eso va
aparte: este commit tenía que poder comprobarse con "los números no cambian".

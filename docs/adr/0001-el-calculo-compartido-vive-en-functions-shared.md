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

## La regla que no tenía casa: quién puede tocar una foto

La audiencia de los eventos era una regla con casa canónica y una copia de más.
Las fotos del bucket `media` eran lo contrario: **no tenían casa en ninguna
parte**. Las cuatro políticas del bucket --SELECT, INSERT, UPDATE y DELETE--
decían solo `bucket_id = 'media'` para `authenticated`, sin mirar la ruta ni el
papel de quien pedía, así que cualquiera que hubiera entrado en la app podía
leer, sobrescribir o borrar la foto de cualquier alumno saltándose la pantalla.
Ninguna pantalla lo ofrecía, y ningún `.sql` del repo las tocaba: la regla
existía solo en lo que las pantallas se abstienen de hacer, que es la peor casa
posible.

Salió al darle dueño al bucket en el cliente (ADR-0002, undécima tanda) y se
cerró aparte, en `supabase/sql/media_photo_policies.sql`, por el mismo motivo
que la audiencia de los eventos: este cambio **sí mueve números** --hay gente
que deja de poder hacer cosas-- y el otro tenía que poder comprobarse con «los
números no cambian».

La regla tiene dos mitades, y la segunda es la que no se ve venir:

- **Se ve la foto de quien se puede ver la ficha.** Basta un
  `EXISTS (SELECT 1 FROM public.students s WHERE s.id = ...)`: la RLS de la
  tabla se evalúa dentro, así que la visibilidad se hereda entera y aquí no se
  repiten ni los grupos del catequista ni las etapas del coordinador. Es lo
  mismo que ya hacía `student_public_access_select_policy.sql` con el ID
  público de un alumno.
- **Se cambia la foto de quien se puede cambiar la ficha**, y eso **no** se
  puede hacer con un `EXISTS`, porque un `EXISTS` pregunta por el permiso de
  lectura. Leer y escribir no son lo mismo: un monitor con usuario de la app ve
  su propia ficha y no puede editarla. Esa mitad llama a `can_access_student`,
  `can_manage_profile` y `can_manage_monitor`, que son las funciones que ya
  usan las políticas de cada tabla.

Y una consecuencia que conviene tener presente: **las dos funciones de apoyo
nuevas son las únicas del proyecto sin `SECURITY DEFINER`**, a propósito. Todas
las demás lo son para poder leer `profiles` sin caer en la RLS de `profiles`;
estas dos tienen que ser lo contrario, porque lo que hacen es *preguntar* por la
RLS de la tabla. Puestas como DEFINER, el `EXISTS` vería todas las filas y la
política diría sí a todo **sin que nada fallara**, que es el agujero de partida
otra vez. Lo vigila una prueba que mira el cuerpo de las dos funciones dentro
del `.sql`, y no el fichero entero, porque la cabecera del fichero habla de
`SECURITY DEFINER` justamente para decir que no lo son.

Lo que esto deja peor, dicho a propósito: una foto cuya ficha ya no existe deja
de poder borrarse desde la app. Las dos edge functions que la limpian
--`promote-academic-year` y `delete-user`-- siguen pudiendo, porque usan la
clave de servicio y se saltan la RLS. Y por el lado del cliente se cierra
invirtiendo el orden: `borrarAlumno` y `borrarMonitor` vacían la carpeta
**antes** de borrar la ficha. Que ese orden sea obligatorio no se ve mirando la
función --al revés funcionaba igual de bien mientras las políticas estaban
abiertas--, así que lo fija una prueba.

Con eso, **los tres retratados tienen quien les vacíe la carpeta**, que era lo
último que faltaba: el alumno por su baja y por la promoción de curso, el
monitor por la suya, y el catequista en `delete-user`, que antes borraba solo
la ruta apuntada en su ficha --y por eso le dejaba atrás la foto de otra
extensión-- y ahora borra la carpeta, sin tener que leer la columna. Lo
comprueba una prueba que recorre los tres `RETRATADOS` y busca quién vacía la
carpeta de cada uno: si apareciera un cuarto, diría que nadie borra la suya.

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

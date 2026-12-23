# Glosario

Los términos del dominio, tal como los usa el código. Si un nombre nuevo no está
aquí, o se añade, o se usa el que ya existe. Dos nombres para la misma cosa es
cómo empiezan los desajustes.

## Calendario

**Curso**
Del 1 de septiembre al 31 de agosto. Es la unidad de todo: los porcentajes, los
históricos y el selector de años van por curso. `src/utils/academicYear.ts` es
quien lo calcula (`AcademicYear`, con `key`, `start` y `end`).

**Promoción de curso**
Subir todos los grupos un nivel y dar de baja a los que terminan la catequesis.
Lo hace `promote_academic_year()` **entera dentro de una transacción**: si algo
falla a mitad, no se borra nada. Solo el **coordinador global** puede, y solo en
agosto, septiembre u octubre; las dos cosas las comprueba quien las aplica -- la
función de Postgres y la edge function --, y el botón las repite para apagarse.
Al terminar deja una fila en `academic_year_promotions` con el año del curso de
destino, que es único: **esa fila es lo que impide repetirla**. Antes se miraba
si quedaba algún grupo de entrada, y esa heurística se rearmaba sola en cuanto
se creaba el del curso nuevo.
Su dueño en el cliente es `src/app/promocion.ts`, que la pide y lee si ya se
hizo; la tabla **solo se lee** desde el navegador.

**Día lectivo**
Un día en que hay catequesis, de la tabla `class_days`. Cada **etapa** de
catequesis tiene su propio calendario: preconfirmación y confirmación no
coinciden. Es el **denominador** de la **tasa** de un alumno: un día lectivo sin
registro cuenta como ausencia, no se descarta.

**Día de actividad**
El equivalente del día lectivo para comunión y postcomunión, que tienen
calendarios independientes entre sí. Los **monitores** pasan lista sobre estos,
no sobre días lectivos.

**Calendario**
Los días de una **etapa**: lectivos las dos de catequesis, de actividad las dos
de monitores. Son cuatro calendarios independientes en dos tablas, y el resto
de la app los pregunta igual (`StageCalendars`, una lista de días por etapa).
Su dueño en el cliente es `src/app/calendarios.ts`, y `calendarioDe(etapa)`
dice en qué tabla vive cada uno, para que nadie más tenga que saberlo.

**Corte**
El último día que entra en el cálculo: hoy si el curso está en marcha, su último
día si ya terminó. Un día lectivo futuro no cuenta como ausencia.

## Personas

**Catecúmeno** (también *alumno*, *niño*)
Un menor apuntado a la catequesis, en la tabla `students`. El **censo** es el
conjunto de todos ellos.

**Catequista**
Quien da la catequesis. Es un perfil de la app (`profiles`), con cuenta propia.
El **equipo** son los catequistas, y "asistencia del equipo" es la suya, no la de
los niños.

**Equipo**
Los perfiles de la app, en la tabla `profiles`. Su dueño en el cliente es
`src/app/equipo.ts`, que es también el único que invoca las tres edge functions
que dan de alta, borran o cambian la contraseña de un usuario.
Al cliente solo le dejan **leer y actualizar** un perfil: la fila nace con un
trigger de `auth.users` (`handle_new_user`) y se borra en `delete-user`, con la
clave de servicio. El nombre se guarda **en mayúsculas**, de eso se encarga un
trigger (`trg_profiles_uppercase`), y `enMayusculas` es la copia del cliente,
que existe para que el estado local coincida sin volver a leer la fila.
Quién puede crear, borrar o editar a quién lo decide `can_manage_profile()` en
SQL, y el papel y la etapa los reserva al coordinador general el trigger
`trg_guard_profile_role_stage`, porque la RLS no distingue columnas.

**Monitor**
Quien lleva comunión o postcomunión. **No es un perfil de la app**: vive en la
tabla `monitors` y puede no tener cuenta. Por eso los eventos específicos, que se
dirigen a una lista de perfiles invitados, nunca le aplican.
Si llega a tener cuenta, `monitors.profile_id` la señala, y es lo que le permite
conservar su historial. Su dueño en el cliente es `src/app/monitores.ts`.
El nombre se guarda **en mayúsculas**, y de eso se encarga un trigger
(`monitors_name_upper.sql`); `toMonitorName` es la copia del cliente, que existe
para que el estado local coincida sin volver a leer la fila.

**Coordinador de etapa / coordinador general**
El de etapa lleva una (`profiles.stage`); el general no tiene etapa y lleva
todas. La diferencia decide qué ve y qué puede gestionar.

**Coordinador de camino**
Un **catequista** (`profiles.role = 'camino'`) que además consulta toda su
etapa, preconfirmación o confirmación según `profiles.stage`, y lleva sus
eventos y su propio correo. No edita a los niños, los grupos, el calendario ni
la asistencia de los días lectivos; con los grupos a los que esté vinculado
conserva lo de cualquier catequista. **No es un coordinador de etapa**:
`can_access_stage()` no lo incluye, y lo suyo está en
`supabase/sql/camino.sql`.

**Grupo**
Un grupo de catequesis, en la tabla `groups`. Su **etapa** y su curso no se
guardan: se derivan del nombre ("1º PRECONFIRMACIÓN (A)"), y `groups.stage` es
una columna generada con la misma regla que `getGroupStage`. Su dueño en el
cliente es `src/app/grupos.ts`.

**Vínculo**
Que un **catequista** lleva un **grupo**, en la tabla `group_catechist`. Un
catequista puede llevar varios y un grupo tener varios. De los vínculos salen
las **etapas** efectivas de un catequista, que no están en su perfil, y el
`catechistIds` de cada grupo, que lo rellena `selectors` y no viene en la fila.

## Fotos

**Foto**
La foto de un **catecúmeno**, un **catequista** o un **monitor**. No está en su
tabla: el fichero vive en el bucket `media` del Storage y la tabla guarda solo
`photo_path`, la ruta. Su dueño en el cliente es `src/app/fotos.ts`, el único
que abre el bucket, y lo vigila la regla 6 de `duenosDeTablas.test.ts`.
Nunca se enseña la ruta: lo que se pinta es una **URL firmada**, válida una
hora, que calcula `urlDeFoto` y que devuelve `""` si falla, porque una foto que
no carga no es motivo para romper la pantalla.
Quién puede verla y quién cambiarla lo deciden las políticas del bucket, en
`supabase/sql/media_photo_policies.sql`, con una regla de dos mitades: **se ve
la foto de quien se puede ver la ficha** --un EXISTS contra la tabla, que
hereda su RLS entera-- y **se cambia la de quien se puede cambiar la ficha**
--las mismas funciones que usan las políticas de cada tabla--. Hasta ese
fichero no estaba escrito en ninguna parte: las cuatro políticas decían solo
`bucket_id = 'media'` para cualquiera que hubiera entrado en la app, y era la
segunda excepción explícita al ADR-0001, como la de quién puede borrar una
incidencia.

**Retratado**
Cuál de los tres es, porque de eso dependen la carpeta y el nombre del
fichero: el alumno guarda `students/<id>/photo.<ext>`, el catequista
`profiles/<id>/avatar.<ext>` y el monitor `monitors/<id>/avatar.<ext>`. Que uno
sea `photo` y los otros dos `avatar` no responde a nada --cada pantalla se
escribió por su lado--, y no se unifica porque cambiar una letra de esas rutas
deja huérfana toda foto ya subida. Las rutas viven en
`supabase/functions/_shared/fotos.ts`, porque la edge function de la
**promoción de curso** calcula la misma carpeta para borrarla.

**Carpeta de fotos**
Todo lo que hay bajo `<carpeta>/<id>`. En el Storage no hay carpetas de verdad:
borrar la de alguien es listar lo que empieza por ese prefijo e irlo borrando.
Se borra la carpeta entera y no la ruta que diga la tabla, que es lo que limpia
también la **foto huérfana**.

**Foto huérfana**
El fichero que se queda en el bucket cuando la foto nueva tiene otra extensión.
La subida es un `upsert` sobre una ruta concreta, así que `avatar.jpg` y
`avatar.png` conviven y la tabla apunta a la última. En la subida no se
arregla: el arreglo sería vaciar la carpeta antes, y eso convierte una subida
en una operación destructiva.
Se limpia en todo lo que vacía la **carpeta de fotos** entera, que ya es
cualquier baja: quitar la foto a mano; dar de baja a un **catecúmeno** o a un
**monitor**, que vacían la carpeta *antes* de borrar la ficha porque después
la política del bucket ya no lo permitiría; borrar a un **catequista**
(`delete-user`); y la **promoción de curso**. Así que una huérfana solo vive
entre dos subidas de distinta extensión.

## Asistencia

**Casilla**
Lo que se marca de un día: catequesis y misa para un alumno o un catequista;
actividad y misa para un monitor de postcomunión; solo actividad para uno de
comunión. Cada casilla tiene un **peso**.

**Peso del día**
Lo que suma un día, de 0 a 1, repartido entre sus casillas. Catequesis 0,6 y misa
0,4; postcomunión reparte igual entre actividad y misa; comunión pone todo en
actividad. **Un retraso vale la mitad del peso de su casilla.**

**Ocasión**
Cualquier cosa que entra en el denominador de una **tasa**: un día lectivo, un
día de actividad, un evento o una reunión. Los días se reparten entre casillas;
los eventos y las reuniones son **binarios** (valen 1 y solo si se asistió — un
retraso no puntúa).

**Libro de asistencia**
Lo que está registrado de quién vino: las cinco tablas `student_attendance`,
`catechist_attendance`, `catechist_attendance_events`, `monitor_attendance` y
`monitor_attendance_events`. Su único dueño en el cliente es
`src/app/libroDeAsistencia.ts`. El libro dice **qué hay**; la **tasa** dice
cuánto vale lo que hay, y de eso se encarga `src/domain/asistencia.ts`. Son dos
módulos distintos a propósito.
Una columna nula en el libro es una ausencia, y esa regla vive en un solo
sitio: `libroDeAsistenciaMapeo.ts`.

**Pasar lista**
Marcar una **casilla** de un día, o una **ocasión**, de una persona. No pisa las
otras casillas de ese día: eso es lo que hace `marcarCasilla`.

**Tasa**
El porcentaje de asistencia, de 0 a 100: puntos conseguidos entre ocasiones
pasadas, redondeado. Sin ocasiones pasadas devuelve 100.
Es el mismo número en la app y en el informe mensual; que dejara de serlo fue el
fallo que arregló `ec932dd`.

**Participación de grupo**
Otra medida, la de `HistoricoGrupos`, y **no es una tasa**: excluye del
denominador los días en que nadie del grupo tiene registro, y los cuenta aparte
como días sospechosos. Responde a "¿se pasó lista?", no a "¿vino el niño?".
Devuelve `null` cuando no hay días con datos, no 100.

## Servicios

**Servicio de misa**
Algo que un **catecúmeno** hace en la misa y que se le da por hecho, en la tabla
`mass_services`. Hay tres: **B** de *Bandejas*, **L** de *Lecturas* y **P** de
*Peticiones*. Los botones pintan **siempre la inicial**, y eso es deliberado;
el nombre entero sale solo al pasar por encima (`NOMBRES`, en
`serviciosDeMisaMapeo.ts`), porque el `title` decía «Marcar B» y eso no era ni
la inicial ni el nombre. Cada letra tiene su color: B marrón, L amarillo, P verde.
Una fila `(alumno, tipo)` significa "lo ha hecho", **sin fecha**: se quita
borrándola, y solo desaparece sola cuando el alumno se gradúa
(`promote_academic_year`). Así que un servicio marcado en octubre sigue marcado
en junio, y el curso siguiente también.
Su dueño en el cliente es `src/app/serviciosDeMisa.ts`. Se marcan desde dos
pantallas, la rejilla del grupo y la ficha del alumno, y las dos preguntan lo
mismo al mismo sitio.

## Incidencias

**Incidencia**
Una nota que un **catequista** o un **coordinador** escribe sobre un
**catecúmeno**, en la tabla `incidents`: la fecha en que pasó
(`incident_date`), la fecha en que se apuntó (`registration_date`) y el texto.
Quien la escribe queda en `profile_id`, y eso **lo decide el servidor**: el
trigger `trg_set_incident_profile_id` lo pone a `auth.uid()` pase lo que pase,
y pone también el día de registro si no llega.
Su dueño en el cliente es `src/app/incidencias.ts`. Solo se ven y se escriben
desde una pantalla, y se borran con un `delete`: no se marcan como quitadas.
Desaparecen solas cuando el alumno se gradúa (`promote_academic_year`).

**Quién puede borrar una incidencia**
El coordinador cualquiera, y el catequista la que escribió él. **Esta regla no
la garantiza nadie**: está en el botón (`puedeBorrar`), y la política de
`DELETE` solo pide `can_access_student(student_id)`, así que un catequista
puede borrar la incidencia que otro escribió de un alumno de su grupo si se
salta la pantalla. Queda escrito porque es la excepción al
[ADR-0001](docs/adr/0001-el-calculo-compartido-vive-en-functions-shared.md), no porque esté bien.

## Avisos

**Aviso**
Un push, que manda la edge function `send-push-notifications`. Su dueño en el
cliente es `src/app/avisos.ts`, el único que la llama.
**A quién va y con qué palabras no lo decide él**, porque son dos reglas que no
se parecen: de una incidencia son los catequistas del grupo con una redacción y
los coordinadores de fuera con otra (`avisosDeAlta` y `avisosDeBaja`); de un
evento son los invitados si es específico, y si no, la etapa y el curso, que
los resuelve la propia función en el servidor (`destinatariosDelAviso`).
Quien escribe una incidencia **se avisa a sí mismo**, porque está entre los
catequistas del grupo. Es así desde siempre, no un efecto de haberlo movido.

**Coordinadores a los que avisar**
De algo de un grupo: los globales y los de la etapa de ese grupo. Al coordinador
de la otra etapa no le incumbe. Y al que además es catequista de ese grupo se le
avisa una sola vez, con el texto de los de dentro.

## Eventos

**Evento**
Una cita de la agenda (`parish_events`), dirigida a una etapa y un curso, a
todos, o a una lista de invitados (*evento específico*). Una **reunión** es un
evento cuya etapa es de monitores.
Su dueño en el cliente es `src/app/agenda.ts`, que es también el único que toca
`parish_event_invitees`. La **clase** de evento (de etapa o específico) no se
puede cambiar después de crearlo: cambiaría a quién le cuenta la asistencia ya
pasada. Y un evento específico **sin invitados no lo ve nadie**, ni quien lo
creó, así que no se guarda.

**Cuenta para la asistencia**
`parish_events.counts_for_attendance`. Si es `false`, el evento queda fuera del
denominador de todo el mundo. Solo un `false` explícito lo saca: una caché
antigua sin la columna vale por "sí cuenta".

**Audiencia**
A quién le aplica un evento, y por tanto a quién se le puede descontar. La regla
canónica está en SQL (`profile_sees_event_row()`, y por debajo
`profile_sees_event()` y `profile_stage_grades()`), que es la que aplica la RLS.
Para preguntarla de varios eventos a la vez está `event_audience()`, que es por
donde la pide el informe mensual.
No es lo mismo que "cuenta para la asistencia": un evento puede contar y no ser
tuyo, y al revés. La audiencia dice de quién es el evento; `counts_for_attendance`,
si entra en el denominador de alguien.

## Informes

**Informe mensual**
El texto que escribe la IA sobre un mes, guardado en `monthly_reports`. Hay
como mucho uno por combinación de mes, **alcance**, **etapa** y tipo (la clave
única es `(scope, scope_id, month, stage, report_type)`), y eso es lo que
bloquea el botón: una vez generado el del mes, no se vuelve a pedir.
Lo escribe la edge function `generate-monthly-report` con la clave de servicio:
**el cliente solo lee la tabla**. Su dueño en el cliente es
`src/app/informes.ts`, el único que la consulta y el único que llama a la
función.
Quién puede leer cuál lo deciden dos políticas: un **catequista**, las de los
grupos a los que está vinculado; un **coordinador**, las de su etapa, o todas
si es global.

**Alcance de un informe**
De qué va: de un grupo (`group`), de todos los niños (`all_students`) o del
equipo de catequistas (`all_catechists`). El id del grupo solo acompaña al
primero; con los otros dos la fila lleva `scope_id` nulo, y la función responde
400 si llega al revés.

**Etapa de un informe**
Con qué etapa se guarda, y con la que hay que buscarlo. Los de grupo llevan
`all`, porque el grupo ya es de una etapa concreta. Los de «todos» y «equipo»
de un **coordinador de etapa** son solo de su etapa y la llevan; los del
coordinador global, `all`. Un catequista no aporta etapa aunque su perfil tenga
una, y comunión y postcomunión no generan informes: no tienen niños ni
catequistas.
La regla la comparten la app y la función, así que vive en
`supabase/functions/_shared/informe.ts`
([ADR-0001](docs/adr/0001-el-calculo-compartido-vive-en-functions-shared.md)).
Equivocarla no da error: da «no hay informe este mes».

**Fallo de la IA guardado**
Una fila de `monthly_reports` cuyo `payload` no es un informe, sino el error de
Gemini: sin resumen, con `error: true`, o con un resumen que empieza por las
marcas que dejaban las versiones antiguas de la función. **No cuenta como
informe**: no se enseña y no bloquea el mes, y la pantalla explica por qué
parecía generado. `esFalloDeLaIA` es quien lo dice, y lo dice igual en el
navegador y en el servidor.

## Pantallas

**Vista**
Una pantalla de la app. La lista está en `TODAS_LAS_VISTAS`
(`src/types/app.ts`) y el tipo `View` se deriva de ella, así que no pueden
separarse.

**Permisos de pantalla**
Quién puede abrir cada vista. La regla se declara una sola vez, en
`src/app/navigation.ts` (`roles`, `globalCoordinatorOnly`,
`hiddenForMonitorStage`), y la responden `getNavigationSections` para el menú y
`canSeeView` para todo lo demás: el redirect por cambio de papel y la puerta
del render. **No se repite en ningún otro sitio**; que el render la reescribiera
a mano dejaba nueve vistas sin comprobar.

**Pantalla de entrada**
`vistaInicial(user)`: la primera del menú de ese usuario. Con ella arranca al
iniciar sesión, y a ella se le devuelve si se queda en una que ya no le
corresponde.

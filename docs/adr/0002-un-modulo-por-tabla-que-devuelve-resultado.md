# ADR 0002 — Un módulo por tabla, que devuelve `Resultado` y no avisa

- **Fecha:** 1 de diciembre de 2026
- **Estado:** aceptada y **aplicada entera**. Once tandas: el censo, el libro de
  asistencia, los grupos, los calendarios, los monitores, la agenda, el equipo,
  los servicios de misa, las incidencias, la promoción de curso con los
  informes mensuales y, la última, el bucket `media`, que no es una tabla.
  **No queda ninguna tabla que el cliente toque sin dueño**, y eso ya no es una
  afirmación de este documento: es la regla 5 de
  `src/app/duenosDeTablas.test.ts`, que recorre el cliente buscando
  `.from("...")` y falla si encuentra una tabla que no esté en el mapa. El
  bucket tampoco: la regla 6 dice que solo `src/app/fotos.ts` lo abre
- **Comprobado a mano el 2 de diciembre de 2026**, con la app corriendo y las
  cinco tandas ya en producción: las 37 comprobaciones de
  `docs/pruebas-manuales.html`, todas en verde. Entre ellas las tres que
  ninguna prueba automática alcanza: que la puerta única del render no deja
  ninguna vista en blanco en ninguno de los cuatro perfiles, que leer las
  tablas de asistencia en vez de las vistas `*_norm` no cambia qué filas se
  ven (`security_invoker`), y que una copia offline de antes del refactor
  sigue sirviendo porque las claves de caché no cambiaron.

## Contexto

`App.tsx` tenía 32 manejadores de escritura, 47 llamadas a `supabase.from(...)`,
70 `alert(` y 118 setters, y había 23 llamadas más repartidas por componentes.
Cada manejador era su propio adaptador: conocía la tabla, los nombres de las
columnas, la traducción a la forma de la app, el texto del error y cómo
parchear el array del estado. Los cuatro pasos —`blockIfOffline`,
leer-modificar-escribir, `alert`, parchear— se repetían 32 veces.

Dos cosas lo hacían más que un problema de estética:

- **El mapeo fila↔app estaba en tres sitios para una sola tabla**
  (`loaders.loadStudents`, `addStudent`, `updateStudent`) y los tres eran algo
  distintos: uno recortaba la fecha a diez caracteres y los otros no, uno
  devolvía `null` para el colegio ausente y los otros `""`. No se había notado
  porque `birth_date` es una columna `date` y porque nadie compara `school` con
  `null`. Es la misma situación de la que venía el cálculo de la asistencia
  antes de `f269dce`.
- **`students` tenía dos escritores**: App para los datos del alumno y
  `StudentList` para `photo_path`. No se pisaban porque el payload de App no
  incluía `photo_path`. Suerte, no diseño.

Y nada de eso se podía probar: `src/lib/supabaseClient.ts` lanza al importarse
si falta `VITE_SUPABASE_URL`, así que cualquier módulo que lo importe, aunque
sea de paso, no se puede cargar en una prueba.

## Decisión

**Un módulo por tabla, en `src/app/`, dueño de todo lo que se sabe de ella:**
las columnas, el mapeo en los dos sentidos, las lecturas y las escrituras. El
primero es `src/app/censo.ts`, para `students`.

Cuatro reglas:

1. **El mapeo va en su propio fichero** (`censoMapeo.ts`), sin importar nada.
   Es lo que se puede probar, y es donde estaba la divergencia.
2. **El módulo devuelve `Resultado<T>`** (`src/app/resultado.ts`) y **no avisa
   al usuario**. Nada de `alert` dentro.
3. **La puerta de la conexión y el aviso de error están en App**, en un solo
   envoltorio (`escribir`), no en los módulos: si hay conexión es estado de la
   app, no de los datos.
4. **Un solo escritor por tabla.** Si un componente necesita escribir, llama al
   módulo.

El parcheo del estado local se queda en App —es estado de vista— pero pasa por
`reemplazar` / `quitar` (`src/app/listas.ts`) en vez de escribirse a mano.

`loaders.ts` se queda con las entidades que todavía no tienen módulo, y se irá
vaciando conforme les llegue el turno.

## La segunda tanda: el libro de asistencia

`src/app/libroDeAsistencia.ts` es dueño de las cinco tablas de asistencia. La
situación era la misma del censo y un poco peor: tres escritores en dos
ficheros (`catechist_attendance` tenía dos, igual que `students`) y cuatro
lectores en tres ficheros, uno de ellos leyendo una vista.

Dos cosas que esa tanda añade a las cuatro reglas:

5. **Una sola implementación con un descriptor por público**, no un módulo por
   tabla cuando las tablas son la misma cosa. `LISTA_DE_ALUMNOS`,
   `LISTA_DE_CATEQUISTAS` y `LISTA_DE_MONITORES` solo dicen qué tabla, qué
   columna identifica a la persona y qué casillas tiene. La clave del `upsert` y
   la lista de columnas se **derivan** del descriptor, en vez de estar escritas a
   mano en cinco sitios: una letra mal puesta en un `onConflict` duplica filas
   sin decir nada.
6. **Si una regla la hace cumplir SQL, va en SQL; si no, va con el escritor.**
   Es el criterio del ADR-0001 aplicado al revés. La audiencia se fue a SQL
   porque la RLS es quien la aplica. «Una columna nula es una ausencia» no la
   aplica nadie: es un valor por defecto al leer, y quien decide si puede
   aparecer un `null` es quien escribe la columna. Estaba en seis sitios, dos de
   ellos vistas de la base de datos; ahora está en el mapeo.

Y una prueba nueva sostiene la regla 4, que hasta ahora era un `grep` a mano:
`src/app/duenosDeTablas.test.ts` recorre el cliente y afirma que cada tabla con
dueño solo la toca su módulo. **Las entidades que faltan añaden su línea ahí**:
censo ✓, asistencia ✓, grupos ✓, calendarios ✓, monitores ✓, agenda ✓, equipo,
más `incidents`, `mass_services` y `monthly_reports`, que viven solo en
componentes.

## La tercera tanda: los grupos

`src/app/grupos.ts` es dueño de `groups` y `group_catechist`. Tres cosas que
esta tanda añade:

7. **"El único" quiere decir "el único del cliente", y hay que decirlo.** La RPC
   `create_group_with_students` escribe `groups`, `group_catechist` y
   `students` en una transacción, que es justo lo que no se puede hacer desde
   el navegador: por eso está en SQL y se queda ahí. Lo que es del módulo es la
   llamada. Y las edge functions escriben lo que necesiten, porque corren en
   otro runtime y no pueden importar estos módulos.
   `duenosDeTablas.test.ts` tenía un agujero por esto —mirar `.from()` no ve
   una RPC— y ahora vigila también desde dónde se llama cada RPC que escribe
   una tabla con dueño.
8. **Antes de traer un manejador, comprobar que lo llama alguien.** De los
   cinco de grupos, dos estaban muertos: `addGroup` y `removeGroup` no se le
   pasaban a nadie. Se han borrado en vez de mudarlos, y con ellos
   `contarAlumnosDeGrupo`, que traje al censo en `381d983` justificándolo con
   un llamante que no existía.
9. **Dos granularidades de la misma escritura son una sola escritura.**
   `group_catechist` la escribían un cambio en bloque y un alta/baja de uno en
   uno, y el segundo terminaba con `loadBaseData`, o sea recargando perfiles,
   alumnos, eventos, calendarios, monitores y los miles de filas de asistencia
   para enterarse de una fila. Marcar un grupo suelto se expresa ahora como el
   conjunto que tiene, más o menos ese grupo, y pasa por el mismo camino.

## La cuarta tanda: los calendarios

`src/app/calendarios.ts` es dueño de `class_days` y `monitor_activity_days`.
Era el caso más limpio: los dos lectores de `loaders.ts` eran la misma función
copiada, y la escritura llevaba dentro un `if` por etapa repetido cuatro veces.
Dos cosas más:

10. **Lo que afirma la prueba de dueños hay que escribirlo, no sobreentenderlo.**
    Se llamaba "una tabla, un dueño" y comprobaba algo más estrecho. Los tres
    agujeros que ha tenido salieron todos de usarla, no de escribirla:
    `.rpc()` (los grupos) y `.from(variable)` (los calendarios) le pasaban por
    delante. El tercero se cierra con una regla sobre la **forma** y no sobre
    los nombres — un `.from()` con el nombre en una variable solo vale en un
    módulo dueño de tablas o en `paginado.ts` —, y la cabecera de la prueba
    dice ahora las tres cosas que afirma y la que sigue sin ver.
11. **Dos estados que un `useMemo` juntaba son un estado.** `classDaysByStage`
    y `monitorActivityDays` existían porque venían de dos tablas, y un memo los
    unía en un `StageCalendars` "para que el resto de la app pregunte siempre
    igual". Ahora vienen juntos del módulo: un estado, un setter, y el
    `toggleCalendarDay` pasa de 55 líneas a 8. Las dos consultas siguen siendo
    dos, cada una con su propio fallo, porque la RLS le da a un catequista cero
    días de actividad y eso no puede llevarse sus días lectivos.

## La quinta tanda: los monitores

`src/app/monitores.ts` es dueño de `monitors`. Nueve escrituras en `App.tsx`,
el mapeo tres veces y la lista de columnas tres veces. Dos cosas que añade:

12. **Que el módulo no avise no es una regla de estilo, es lo que permite esto.**
    Dos de las nueve escrituras avisan con `console.warn` y no con `alert`,
    porque pasan de refilón al nombrar o quitar un coordinador y no deben
    interrumpir esa operación. Con el módulo devolviendo `Resultado`, quien
    llama decide si eso se grita o se susurra, y las dos conviven sin un
    parámetro que diga "esta vez no avises". Lo mismo con `linkMonitorProfile`,
    que no pasa por `escribir` porque va dentro de una operación que ya cruzó
    la puerta de la conexión.
13. **Una regla que SQL hace cumplir puede tener copia en el cliente, si se
    dice por qué.** El nombre en mayúsculas lo pone un trigger
    (`monitors_name_upper.sql`), que es el sitio canónico por el criterio del
    ADR-0001. La copia del cliente (`toMonitorName`) se conserva porque en la
    edición **no se relee la fila**: sin ella, el estado local mostraría el
    nombre sin convertir hasta la siguiente carga. En el alta sí se relee, así
    que ahí es redundante. Por eso la escritura devuelve el nombre que ha
    escrito, en vez de dejar que quien llama lo recalcule.

## La sexta tanda: la agenda

`src/app/agenda.ts` es dueño de `parish_events` y `parish_event_invitees`. El
mapeo de la fila estaba tres veces, y por primera vez las reservas de las tres
**no coincidían**: ante una fila sin etapa, el lector decía "para todo el
mundo" y las dos escrituras decían "lo que pidió el usuario". Ninguna puede
dispararse, porque las cuatro columnas son `NOT NULL DEFAULT` (comprobado en
`stages.sql`, `event_grades.sql` y `event_invitees.sql`), pero de una fila sin
etapa solo puede haber una respuesta. Gana la del lector.

14. **Un orden de escritura puede ser una invariante, y entonces se prueba.**
    `cambiarInvitados` añade antes de quitar: al revés, un fallo entre las dos
    consultas dejaría el evento sin invitados, y un evento específico sin
    invitados no lo ve nadie, ni quien lo creó. Antes eso era un comentario
    dentro del manejador; ahora es una prueba que simula las dos órdenes y
    comprueba el estado intermedio.
15. **Cuando una escritura compensa a mano, la compensación va con ella.**
    `crearEvento` borra el evento que acaba de crear si los invitados no
    entran. Estaba en App, lejos de las dos consultas que compensa; ahora está
    en el módulo, donde se entiende lo que compensa y por qué.

## La séptima tanda: el equipo

`src/app/equipo.ts` es dueño de `profiles`, **y además** el único sitio del
cliente que invoca `create-catechist`, `delete-user` y `reset-password`. Eso es
nuevo: hasta aquí un dueño lo era de una tabla, y esta tabla tiene dos puntas
que el cliente no puede tocar.

16. **Una tabla que el cliente no puede insertar ni borrar sigue necesitando
    dueño.** `profiles` no tiene política de INSERT ni de DELETE: la fila nace
    con `handle_new_user`, un trigger de `auth.users`, y muere en
    `delete-user`, con la clave de servicio. Lo que el cliente puede hacerle es
    leerla y actualizarla, y eso es lo que el módulo tiene. El alta y la baja
    son peticiones a una edge function, no filas, y el módulo las lleva porque
    desde quien llama son escrituras de la misma persona.
17. **Lo que se le pide a una edge function es una petición, no una orden.**
    `create-catechist` decide el papel y la etapa leyendo el perfil de quien
    llama: a un coordinador de etapa le crea un catequista de SU etapa pida lo
    que pida. El módulo no repite ese criterio (ADR-0001: la regla va donde se
    hace cumplir); manda la petición y cuenta la respuesta.
18. **Una regla de dueños que solo mira `.from()` no ve una edge function.**
    Es el tercer agujero que se le encuentra a `duenosDeTablas.test.ts`, y el
    mismo de antes con otra puerta: primero fue `.rpc()`, luego
    `.from(variable)`, ahora `functions.invoke()`. La prueba afirma ya cuatro
    cosas, y cada una salió de usar la anterior.
19. **`escribir` no vale para una lectura cuyo valor bueno puede ser `null`.**
    `buscarPerfilPorCorreo` devuelve `null` cuando el correo está libre, que es
    el caso normal, y `escribir` devuelve `null` cuando algo falla: los dos se
    confundirían. Queda dicho en la cabecera de esa función, porque es un filo
    de `escribir` y no de ella.

El mapeo de la fila estaba tres veces -- el arranque, el login y la lista del
equipo -- y las tres diferían en tres cosas, todas sin consecuencia visible: de
dónde sale el correo (gana la sesión de auth, que es con lo que se entra), si
se pone `attendanceHistory: []` (ahora sí, como en los otros dos mapeos; nadie
lo lee del usuario actual) y un `.slice(0, 10)` que en una columna `date` no
hace nada.

### Lo que esta tanda encontró

**El volcado de seguridad del repo está viejo, y para `profiles` engaña.**
`supabase/dump/db_dump.json` es una exportación real de la base de datos, pero
se hizo **antes** de ejecutar `supabase/sql/stages.sql`, en el mismo commit
(`31fe575`). Así que muestra las políticas que ese fichero borra
(`profiles_read_all_authenticated`, `coordinator can update any profile`), no
las que crea (`profiles_select_visible`, `profiles_coordinator_update`), y no
tiene ni la función `can_manage_profile()` ni el trigger
`trg_guard_profile_role_stage`.

Leerlo sin saberlo lleva a concluir que `delete-user` y `reset-password` están
rotos y que cualquiera puede cambiarse el `role` de su propia fila. **No es
así**: el 2 de diciembre de 2026 se comprobó contra la base de datos que las
tres cosas existen, con esta consulta de solo lectura:

```sql
select
  exists (select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname = 'can_manage_profile')          as tiene_can_manage_profile,
  exists (select 1 from pg_trigger t
          join pg_class c on c.oid = t.tgrelid
          where c.relname = 'profiles'
            and t.tgname = 'trg_guard_profile_role_stage') as tiene_guard_trigger,
  exists (select 1 from pg_policies
          where tablename = 'profiles'
            and policyname = 'profiles_coordinator_update') as tiene_politica_nueva;
```

Las tres dieron `true`. Para `profiles`, **la fuente es `stages.sql` y no el
volcado**. Queda pendiente reexportarlo con
`supabase/sql/dump_security_objects.sql`, que es lo que lo deja al día; hasta
entonces esta nota es lo que evita el error.

**El aviso de las edge functions sí ha cambiado.** Los cinco sitios que
llamaban a una leían el error de tres maneras, y dos (`delete-user`,
`reset-password`) no lo leían: enseñaban "non-2xx status code", que no dice
nada. Ahora los cinco enseñan la razón que da la función. Es la única cosa de
esta tanda que un usuario puede notar, y se nota para bien.

## La octava tanda: los servicios de misa

`src/app/serviciosDeMisa.ts` es dueño de `mass_services`. Es la primera tabla
de esta serie que `App.tsx` **no tocaba nunca**: vivía entera en dos pantallas,
`ServicesManagement` (la rejilla del grupo) y `StudentList` (la ficha del
alumno), con tres consultas cada una.

Y es el caso que abrió este ADR, repetido: **dos escritores de una tabla que no
saben el uno del otro**. No era parecido, era el mismo código dos veces --
misma lectura, mismo alternar optimista con vuelta atrás, mismo texto de aviso
("Error guardando servicio") -- más `type ServiceType = "B" | "L" | "P"`
declarado dos veces y la tabla de los tres tipos con sus clases de Tailwind
copiada otras dos.

20. **Lo que no pasa por App también puede tener dos escritores.** Las seis
    tandas anteriores salieron de mirar `App.tsx`, y por eso esta tabla no
    apareció hasta el final: no estaba allí. El criterio no es "lo que App
    toca", es "lo que una tabla tiene de dueños".
21. **El dominio y el aspecto se separan, pero no en el mismo sitio.** Los tres
    tipos y su orden son de la columna y viven en el mapeo; los colores con que
    se pintan son de cada pantalla y se quedan allí, leyendo la lista. Así la
    lista tiene un solo sitio sin meter Tailwind en un módulo de datos.
22. **Un comentario que repite una lista se queda viejo.** La regla nueva de
    `duenosDeTablas.test.ts` -- que las tres letras solo estén escritas en su
    mapeo -- saltó la primera vez que se usó, y lo que pilló no fue código:
    fue un `// studentId -> Set("B"|"L"|"P")` que ya no decía la verdad. Se
    deja saltando con los comentarios a propósito.

**Los nombres decían "hoy" y la tabla no sabe qué día es.** En la ficha del
alumno el estado se llamaba `servicesToday`, la carga
`loadStudentServicesToday`, y había **dos `const today = getTodayStr()` que no
se usaban para nada**: ni se filtraba por fecha ni se escribía ninguna.
`mass_services` no tiene columna de fecha, y las filas solo se borran cuando el
alumno se gradúa (`promote_academic_year.sql`), así que un servicio marcado en
octubre sigue marcado en junio y el curso siguiente también. Confirmado que eso
es lo que se quiere; los nombres se han cambiado para que lo digan y los dos
`today` se han ido. El comportamiento no cambia.

**Lo que no se sabe: qué son B, L y P.** La tabla guarda la letra, la pantalla
pinta la letra y un color, y no hay un rótulo que las desarrolle en ningún
sitio del repo. Está dicho así en el GLOSSARY.md y en la cabecera del mapeo, en
vez de inventar un significado.

**Un error de tipos que ya estaba se ha ido solo.** `tsc` pasa de 169 errores
previos a 168: el `insert` a mano de `ServicesManagement` (línea 102) no
resolvía su sobrecarga, y ahora la fila la construye `filaDeServicio`, que está
tipada. Nadie lo veía porque `tsc --noEmit` no está en el build.

## La novena tanda: las incidencias, y el dueño que faltaba

`src/app/incidencias.ts` es dueño de `incidents`. `src/app/avisos.ts` es dueño
de `send-push-notifications`, que era **la última edge function del cliente sin
dueño**.

Esta tanda no sale del mismo sitio que las ocho anteriores. `incidents` **no
tenía dos escritores**: `IncidentsManager` era la única pantalla que la tocaba,
con sus tres consultas. Lo que había era otra cosa.

23. **Una pantalla sola también acumula copias de sí misma.** El reparto de
    destinatarios estaba escrito dos veces en el mismo fichero, a ochenta
    líneas de distancia: al apuntar una incidencia y al borrarla. Mismas tres
    líneas de `new Set`, mismo `filter` para no avisar dos veces al coordinador
    que además es catequista del grupo, mismos dos `if (length > 0)`. El
    criterio "lo que una tabla tiene de dueños" no veía esto, porque el dueño
    era uno.
24. **Y las dos copias no decían lo mismo.** El grupo del alumno se resolvía
    con el recurso empotrado y, si no venía, con el mapa de alumnos de App. La
    copia de la lista miraba las dos cosas; la del aviso de borrado hacía
    `const student = row.student ?? mapa.get(...)` y luego miraba
    `student?.groupId`, así que con un empotrado de `group_id` a `null` ya no
    miraba el mapa: se quedaba sin grupo y **no mandaba ningún aviso**. Se
    queda la de la lista. Hay una prueba que deja las dos por escrito, porque
    es el único sitio de esta tanda donde a propósito no se hace lo de antes.
25. **La regla del dueño vale igual para una función que no escribe nada.**
    `send-push-notifications` toca `push_subscriptions`, que no tiene módulo,
    así que por el criterio de las tablas no le tocaba dueño. Pero tenía cinco
    llamadas en dos ficheros que no se conocían -- cuatro en la pantalla de
    incidencias y una en `App.tsx` --, cada una montando el cuerpo y leyendo el
    error de la respuesta a su manera. Lo que la regla vigila ahí no es una
    tabla: es que eso no vuelva a escribirse dos veces.
26. **El helper genérico se muda cuando le sale el segundo usuario, no antes.**
    Leer el motivo de verdad de un `invoke` que falla nació en `equipoMapeo.ts`
    para las tres funciones del equipo. Al llegar `avisos.ts` dejó de ser del
    equipo y se ha ido a `src/app/erroresDeFuncion.ts`, con el compositor del
    mensaje que era privado de `equipo.ts`. Es lo mismo que le pasó a
    `paginado.ts` saliendo de `loaders.ts`. Un fichero así no se crea el día
    que se escribe la función: se crea el día que la pide otro.

**Lo que el SQL decide y el cliente creía decidir.** El alta mandaba
`profile_id` con el comentario «si tienes trigger/with check, esto puede
omitirse, pero lo envío para compatibilidad». El trigger existe:
`trg_set_incident_profile_id` (BEFORE INSERT, SECURITY DEFINER) hace
`new.profile_id := auth.uid()` **siempre**, y pone `registration_date` a
`current_date` si no llega. Se sigue mandando `profile_id` -- la política de
INSERT exige que valga `auth.uid()` y mandarlo no cuesta nada --, pero ya está
escrito que no sirve para decidir nada.

**La excepción al ADR-0001, encontrada y dejada como estaba.** Quién puede
borrar una incidencia (el coordinador, o quien la escribió) vive **solo en el
botón**: la política de `DELETE` pide únicamente
`can_access_student(student_id)`. Un catequista puede borrar la incidencia que
otro escribió de un alumno de su grupo si se salta la pantalla. Está anotado en
el GLOSSARY.md y en la cabecera del mapeo. Cerrarlo es tocar la política, que es
otra decisión y no de esta tanda.

**La pantalla baja de 866 a 656 líneas** y `App.tsx` se queda sin ninguna
llamada a `send-push-notifications`. `tsc` sigue en 168 errores previos, los
mismos, y ninguno en lo tocado.

## La décima tanda: la promoción de curso y los informes, y el mapa que no se
miraba a sí mismo

`src/app/promocion.ts` es dueño de `academic_year_promotions` y de
`promote-academic-year`. `src/app/informes.ts` es dueño de `monthly_reports` y
de `generate-monthly-report`. Con eso se cierra la serie.

27. **La última forma de tabla: la que el cliente solo lee.** Las dos tienen
    políticas de SELECT y **ninguna de escritura**: la fila la escribe su edge
    function con la clave de servicio, y la RPC de la promoción tiene además
    revocado el permiso a `authenticated`. Así que de estos dos módulos no sale
    ninguna escritura: sale una lectura y una petición. `Resultado` sigue
    valiendo, y aquí cubre un caso nuevo: una lectura que falla puede ser
    simplemente la RLS diciendo que ese informe no es tuyo, y entonces la
    pantalla no avisa de nada. El módulo dice que ha ido mal; quien llama
    decide que eso no merece ruido.
28. **La función que más tablas ajenas escribe era la única excusada por
    escrito.** El comentario de `duenosDeTablas.test.ts` decía que
    `promote-academic-year` «lee `profiles` pero no la toca», dando a entender
    que no escribía nada con dueño. Llama a `promote_academic_year()`, que
    borra `mass_services`, `incidents`, `student_attendance`, `students`,
    `group_catechist` y `groups`, y renombra `groups`: **seis tablas con
    dueño**, más que ninguna otra función del proyecto. Lo que se creía la
    excepción inofensiva era el caso extremo.
29. **Y eso obliga a decir qué es el dueño de una función.** No puede ser «el
    dueño de la tabla que escribe», porque escribe seis. Es **el módulo que es
    dueño de lo que la función es**: aquí, `academic_year_promotions`, la fila
    que la propia función inserta para dejar constancia y que el botón lee para
    no repetirse. La regla 4 sigue diciendo lo mismo -- una función, un sitio
    desde donde se llama --; lo que ha cambiado es cómo se elige ese sitio.
30. **El "non-2xx status code" seguía puesto en la pantalla más destructiva.**
    Tres tandas después de escribir `erroresDeFuncion.ts` para esto,
    `promoteAcademicYear` seguía haciendo `throw new Error(error.message)`, y
    ese mensaje es siempre «Edge Function returned a non-2xx status code». El
    diálogo lo pintaba tal cual. El motivo de verdad -- «Solo el coordinador
    global puede promocionar el curso», «Fuera de plazo», «El curso 26-27 ya se
    promocionó el...» -- venía en el cuerpo y no lo leía nadie. El `if
    (data?.error)` que había para leerlo no se alcanza: con 403 y 400, `data`
    llega a nulo.
31. **El tercer lector del cuerpo era el que lo gastaba.**
    `readInvokeErrorMessage`, dentro de `Reports.tsx`, leía con
    `context.json()` **sin clonar**. Es exactamente el fallo que está
    documentado en `erroresDeFuncion.ts` desde la séptima tanda, encontrado en
    una tercera copia que nadie había mirado. Ahora lee `detalleDelError`, que
    clona, y la frase que ve el usuario se arma en `informesMapeo.ts`, porque el
    `detail` técnico de Gemini solo lo enseña el informe.
32. **El ADR-0001 se aplica a más de un cálculo, y hay que ir a buscarlos.** Dos
    reglas del informe estaban escritas dos veces, cada copia con un comentario
    que decía «tiene que coincidir con la otra». Una coincidía
    (`isFailedReportPayload`) y la otra **no**: la etapa con la que se guarda el
    informe. La función acota la etapa de quien pide a coordinador de
    preconfirmación o confirmación; la pantalla usaba `currentUser.stage` tal
    cual, así que para un coordinador de comunión buscaba filas con
    `stage = 'communion'` que la función nunca escribe. No se veía porque la
    RLS tampoco se las deja leer: el resultado visible era el mismo por otro
    camino. Las dos se han ido a `supabase/functions/_shared/informe.ts`, con
    una prueba que deja las dos fórmulas por escrito.
33. **El mapa de dueños no se miraba a sí mismo.** Su propio comentario lo
    admitía: «lo que sigue sin ver es una tabla que no esté en el mapa, porque
    su entidad todavía no tiene módulo». Era una lista de lo conseguido, no una
    puerta. La regla 5 lo cierra: recorre el cliente buscando `.from("...")` y
    falla si la tabla no está en el mapa. Al escribirla aparecieron **tres
    tablas que nadie había contado**: `school_names` (`loaders.ts`),
    `push_subscriptions` (`src/pwa/push.ts`) y `google_drive_connections`
    (`src/lib/googleDrive.ts`). Ninguna estaba en una pantalla y ninguna tenía
    dos sitios: ya cumplían la regla sin saberlo, y entran en el mapa para que
    sigan cumpliéndola. Lo que el mapa **no** afirma de esas tres es que
    devuelvan `Resultado`.

**Lo que hay que desplegar, sin prisa.** `generate-monthly-report` importa ahora
de `_shared/informe.ts`. El código que se ha movido es idéntico al que corre, así
que la función desplegada se comporta igual hasta que se vuelva a desplegar por
cualquier otro motivo:

```
supabase functions deploy generate-monthly-report
```

**Las cuentas.** `Reports.tsx` baja de 756 a 691 líneas y pierde el cliente de
Supabase; `App.tsx` baja de 2.829 a 2.820 y pierde las dos últimas cosas que
hacía contra Supabase sin módulo. 381 pruebas en 17 ficheros, 57 más que antes.
`tsc` sigue en 168 errores previos, los mismos, y ninguno en lo tocado.

## La undécima tanda: el bucket `media`, que no es una tabla

`src/app/fotos.ts` es dueño del bucket `media`. No es una tabla, y es el primer
dueño de esta serie que no lo es: el criterio es el mismo --un sitio que lo
toca, y que devuelve `Resultado`-- aplicado al otro eje. Las rutas y el borrado
están en `supabase/functions/_shared/fotos.ts`, porque los necesitan los dos
runtimes, y lo que es solo del navegador en `src/app/fotosMapeo.ts`.

34. **La regla 6 era el otro lado de una exclusión de la regla 5.**
    `supabase.storage.from("media")` se escribe igual que una tabla y no lo es,
    así que la regla 5 lo descarta por el `storage` de delante. Al escribirla
    quedó dicho en un comentario y no se siguió el hilo: nadie miraba el
    bucket. Era justo donde hacía falta, porque la subida de una foto estaba
    copiada en tres pantallas y el borrado de una carpeta en cuatro sitios.
    Ahora la regla 6 dice que solo `fotos.ts` lo abre, y que nadie más monta
    una de esas rutas a mano.
35. **Copia literal, no copia parecida.** `deleteStorageFolder` estaba en
    `CatechistManager` y en `StudentList` con los mismos 891 caracteres, los
    mismos comentarios incluidos. Y había una cuarta,
    `deleteStudentFolder` en `promote-academic-year`, que ya recibía su cliente
    como argumento: eso es lo que permitió que la misma función sirva a los dos
    runtimes sin tocar nada más.
36. **Las cuatro compartían un fallo, y arreglarlo abre una salida nueva.** El
    bucle hacía `offset += limit` mientras iba **borrando** lo que listaba: con
    más de 100 objetos bajo un prefijo, los que subían al principio se
    saltaban, y se dejaba sin borrar uno de cada dos lotes. Borrando no hay que
    avanzar nada. Pero al quitar el `offset` aparece una vuelta infinita que
    antes no podía darse --una página entera de objetos sin nombre no tendría
    nada que borrar y la lista volvería igual--, así que hay una salida más, y
    una prueba que se queja a la quinta pregunta en vez de colgarse. El fallo
    no mordió nunca: hay uno o dos objetos por carpeta.
37. **Lo que no se unifica, y con una prueba que lo impide.** Son tres carpetas
    y **dos** nombres de fichero: el alumno guarda `photo.<ext>` y los otros
    dos `avatar.<ext>`. No responde a nada, y tocarlo deja huérfana toda foto
    ya subida, porque la ruta que guarda `photo_path` dejaría de corresponder
    con el objeto del bucket. La prueba las fija carácter por carácter: está
    para que nadie las unifique por limpieza.
38. **Lo que sí se unifica: dos comprobaciones y una frase.** «Es una imagen» y
    «no pasa de 2MB» estaban escritas tres veces, y no las aplica nadie más: el
    bucket acepta lo que le manden. El error de subida tenía dos redacciones
    --«Error subiendo la imagen» en `App.tsx` y «Error subiendo imagen» en los
    dos componentes--; se queda la primera. Es el único texto que ve el usuario
    que cambia en esta tanda.
39. **La regla que no existe en ninguna parte.** Las cuatro políticas del
    bucket --SELECT, INSERT, UPDATE y DELETE-- dicen solo
    `bucket_id = 'media'` para `authenticated`: ninguna mira la ruta ni el
    papel. Cualquiera que haya entrado en la app puede leer, sobrescribir o
    borrar la foto de cualquier alumno si se salta la pantalla, y ningún `.sql`
    del repo las toca. Es la segunda excepción explícita al ADR-0001, como la
    de quién puede borrar una incidencia. **Juntar el código no ha cambiado
    nada de esto**, y quedó escrito en tres sitios --la cabecera de `fotos.ts`,
    el glosario y el mapa de dueños-- precisamente para que «el bucket ya tiene
    dueño» no diera una idea falsa. **Se cerró en el commit siguiente**, en
    `supabase/sql/media_photo_policies.sql`. Eso es cosa del ADR-0001 --una
    regla vive donde se aplica-- y está contado allí.
40. **Una mutación se escapó, y enseñó un agujero de la prueba.** La prueba que
    comprueba que la edge function usa el módulo compartido buscaba el texto
    `_shared/fotos.ts` en el fichero. La cabecera que acababa de escribirse en
    esa misma función nombra el módulo, así que la prueba pasaba aunque el
    import apuntara a otro sitio. Una afirmación sobre un trozo de texto que la
    documentación del propio fichero contiene no afirma nada; ahora busca el
    `from "../_shared/fotos.ts"` y la llamada.
41. **Las pruebas habían empezado a copiarse ellas.** Cerrar los dos huecos
    que quedaban --la foto del monitor y la del catequista-- pedía una prueba
    igual que la del alumno y otra igual que la de la promoción: las mismas
    copias que esta tanda vino a quitar del código. En su lugar hay dos
    tablas, una de bajas y otra de edge functions, con un `it` por fila y no
    uno que las mire juntas, porque en una afirmación sobre varios sitios
    romper uno solo se cuela --es lo que ya enseñó el punto 40--. Y encima va
    la prueba que faltaba: recorrer `RETRATADOS` y exigir que los tres tengan
    quién les vacíe la carpeta. Las demás dicen que cada sitio hace lo que
    debe; esta dice que no falta un sitio, y es la única que se enteraría de
    un cuarto retratado.

**Lo que hay que desplegar, y esta vez sí cambia algo.** Las dos edge
functions, por motivos distintos. `promote-academic-year` importa ahora de
`_shared/fotos.ts` y el código movido **no** era idéntico al que corría: lleva
el arreglo del punto 36. `delete-user` cambia de verdad: borraba la ruta
apuntada en la ficha y ahora vacía la carpeta. Hasta que cada una se
despliegue sigue corriendo la de antes, y ninguna de las dos avisa de nada:

```
supabase functions deploy promote-academic-year
supabase functions deploy delete-user
```

**Las cuentas.** `CatechistManager.tsx` baja de 796 a 747 líneas y
`StudentList.tsx` de 982 a 935; los dos pierden el cliente de Supabase, que lo
único que usaban era el bucket. `App.tsx` baja de 2.820 a 2.807.
`src/lib/media.ts` desaparece: existía solo porque la URL firmada la necesitaban
los módulos de lectura y los de escritura y no había dónde ponerla. 430 pruebas
en 19 ficheros, 48 más que antes, y las 34 mutaciones de la tanda pilladas:
quince al juntar el código, diez en las políticas del bucket, tres en la baja
del alumno y seis al cerrar los dos huecos que quedaban. `tsc` sigue en 168 errores previos, los mismos, y ninguno en lo
tocado.

## Consecuencias

- Una tabla, un sitio donde buscar. El mapeo no puede volver a separarse porque
  solo hay uno.
- Las escrituras se vuelven uniformes: antes unas devolvían `void` y otras
  `Promise<boolean>`, así que quien llamaba no siempre sabía si había salido.
- El fallo a medias deja de esconderse. `updateStudent` escribía en dos tablas
  y, si la segunda fallaba, avisaba y metía en el estado local lo que no se
  había guardado; ahora son dos llamadas y lo que no se guardó no entra.
- Lo que no cambia: sin conexión no se escribe. Sigue siendo un `alert` y no
  una cola de cambios pendientes; eso es otra decisión.

## Qué no hay que "arreglar"

**Los `?: undefined` de `Resultado` no sobran.** La versión bonita de la unión
no compila aquí: `tsconfig.json` no tiene `strict`, y sin `strictNullChecks`
TypeScript no estrecha una unión discriminada cuando el miembro es genérico.
Está explicado en `src/app/resultado.ts`, y comprobado que la versión que hay
compila con `strict` y sin él.

**`censoMapeo.ts` separado de `censo.ts` no es ceremonia.** Juntarlos deja el
mapeo otra vez sin pruebas, porque arrastra el cliente de Supabase, que lanza
al importarse.

**Que poner y quitar un servicio se decida con el estado local tampoco.** Las
dos pantallas miran su propio conjunto para saber si insertan o borran, así que
dos pestañas abiertas pueden pelearse: la que va detrás inserta lo que ya está
o borra lo que ya no está. Era así antes y sigue igual, y es el mismo filo que
`marcarCasilla`. Arreglarlo es un `upsert`, o mirar cuántas filas se borraron,
y es otra decisión.

**La foto de un catequista sigue siendo dos escrituras.** Subirla escribe la
ruta en `profiles` y después `updateUser` escribe el nombre y la fecha de la
misma fila, y acaba recargando todo. Las dos están ahora en el módulo, pero
siguen siendo dos: juntarlas cambia lo que ya está probado a mano, y la
recarga es lo que refresca la URL firmada de la foto en el resto de la app.

**Que un usuario no pueda cambiarse su propia foto no es un olvido de esta
tanda.** `MyAccount` y `AppSidebar` tenían un `handleProfilePhotoChange` que no
llamaba nadie, y con él se ha ido el prop `onUpdateUser` de las dos. Nunca hubo
control para usarlo; cambiar una foto se hace desde la ficha del catequista.
Añadirlo es una función nueva, no un arreglo.

**Que el módulo no avise es el punto.** Un `alert` dentro lo vuelve a atar al
navegador. Si hace falta un aviso distinto en un sitio, el texto va en el
`Resultado` o lo pone quien llama.

**Los dos textos de error de cada `Lista` no son simétricos, y es a propósito.**
Los tres manejadores viejos decían cosas distintas, y el de alumnos además
distinguía el fallo de lectura del de guardado porque tenía dos `alert` en vez
de un `try/catch`. Se conservan uno a uno: unificarlos cambia lo que lee la
gente, y eso es otra decisión.

**Que `marcarCasilla` haga dos viajes tampoco se arregla aquí.** Un `select` y
un `upsert`, como siempre, con una carrera entre los dos: dos personas marcando
casillas distintas del mismo día se pisan. Arreglarlo es un
`ON CONFLICT DO UPDATE` de una sola columna, o sea SQL, y cambia el
comportamiento con concurrencia. Lo que esta tanda consigue es que esté en un
sitio y no en tres.

**`Group.catechistIds` sigue saliendo vacío del mapeo, y no es un olvido.** Los
catequistas de un grupo no están en la fila de `groups`: la relación es
`group_catechist`, y el campo lo rellena después
`selectors.getGroupsWithCatechists`. Partir el tipo en dos —la fila y el grupo
con sus catequistas— sería lo honesto, pero toca `GroupManager` y varios
componentes más. Queda como candidato.

**Al unir las dos escrituras de `group_catechist`, los avisos se unieron
también.** Antes decían "Error asignando catequista" y "Error desasignando
catequista" por un lado y "Error actualizando grupos (insert/delete)" por otro,
y sin conexión decían tres cosas distintas. Ahora hay un camino y un texto. Es
la consecuencia de la decisión, no un descuido.

**El alta de un evento con invitados debería ser una RPC, y no lo es todavía.**
Son dos consultas sin transacción, y por eso `crearEvento` deshace a mano. Lo
correcto es lo que ya se hace con `create_group_with_students`: una función de
Postgres que cree el evento y sus invitados de golpe. No se ha hecho en la
tanda de la agenda porque sería SQL que hay que ejecutar en Supabase, y esa
tanda tenía que poder comprobarse sin tocar la base de datos. Lo mismo vale
para la edición, que escribe la fila y después los invitados: si lo segundo
falla, lo primero se queda hecho.

**Subir una foto al Storage sigue copiado en tres sitios, y no se arregla
aquí.** Validar el tipo y el tamaño, construir la ruta y subir al bucket está
en `changeMonitorPhoto`, en `CatechistManager` y en `StudentList`. Es el bucket
`media`, no una tabla: otro eje, otro criterio, y meterlo en una de estas
tandas la haría imposible de comprobar con "los números no cambian". Lo que sí
es de cada módulo es guardar la **ruta** (`guardarFotoDeAlumno`,
`guardarFotoDeMonitor`).

**Las vistas `v_catechist_attendance_norm` y
`v_catechist_attendance_events_norm` siguen en la base de datos y la app ya no
las lee.** No se borran en el mismo commit porque borrar una vista es SQL y es
otro paso. Conviene saber que la de eventos **no selecciona `event_id`**, así
que nunca sirvió para emparejar una ocasión: por eso la app leía esa tabla
directamente mientras usaba la vista para la otra.

**Que quien escribe una incidencia se avise a sí mismo tampoco.** Está entre los
catequistas del grupo, así que le llega un push contando lo que acaba de hacer.
Era así antes de que esto tuviera módulo. Quitarlo es cambiar lo que la app
hace, no moverlo de sitio.

**Que la fila de `incidents` no se convierta en un objeto del dominio tampoco.**
No hay un tipo `Incidencia` en `types.ts`, y meterlo ahora cuesta dos cosas: la
caché de sin conexión guarda filas, así que habría que leer también la forma
antigua (lo que en la agenda es `deCacheAntigua`), y la pantalla necesita de
todas formas el mapa de alumnos de App para rellenar el nombre cuando el recurso
empotrado viene vacío.

**Que el botón de promocionar mienta cuando no puede leer la tabla tampoco.** Si
la lectura de `academic_year_promotions` falla, `App.tsx` pone la fecha de la
última promoción a ahora mismo: el botón queda bloqueado, que es el lado seguro,
pero el texto dice «Ya se promocionó el <hoy>», que no es verdad. Era así antes
de que esto tuviera módulo, y cambiarlo es escribir otro mensaje -- «No se pudo
comprobar si ya se promocionó» --, no mover nada de sitio.

**Las tres tablas que entraron en el mapa sin convertirse tampoco.**
`school_names`, `push_subscriptions` y `google_drive_connections` están en el
mapa de dueños porque ya las tocaba un solo módulo cada una, y así se quedan
vigiladas. Ninguna devuelve `Resultado`: `loaders.ts` es una consulta de
consulta que no escribe, y las otras dos son infraestructura del navegador (el
push y la conexión con Drive), no pantallas haciendo cosas con Supabase. El mapa
afirma quién las toca, no cómo contesta.

**El ensayo de la promoción, que existe y no lo llama nadie.**
`promote_academic_year(p_dry_run => true)` calcula la promoción entera y la
descarta lanzando una excepción, y la edge function lo acepta como
`{ dryRun: true }`. Desde la app no se usa: el diálogo enseña lo que va a
borrar con los datos que ya tiene en memoria. Se deja dicho para que no se
confunda con código muerto.

**El `data?.error` que ya no se alcanza se queda.** Las negativas de las dos
funciones vienen con 403 y 400, y un código que no es 2xx llega por `error` con
`data` a nulo, así que mirar `data.error` no sirve hoy para nada. Se queda
escrito, con el por qué: solo valdría si alguna contestara 200 con un error
dentro, y no cuesta nada.

**La foto huérfana que deja un cambio de extensión tampoco.** La subida es un
`upsert` sobre una ruta concreta, así que si la foto era `avatar.jpg` y la nueva
es `avatar.png` las dos se quedan en el bucket y la tabla apunta a la nueva.
El arreglo es vaciar la carpeta antes de subir, y eso convierte una subida en
una operación destructiva: si el borrado sale bien y la subida no, la persona se
queda sin la foto que tenía. Lo que sí vacía la carpeta entera, y con ella el
huérfano, es todo lo que la vacía: quitar la foto a mano, y dar de baja a
cualquiera de los tres retratados. Así que un huérfano solo vive entre dos
subidas de distinta extensión.

**Que el alumno guarde `photo` y los otros dos `avatar` tampoco.** Ya no es un
descuido repartido por tres pantallas: está en una tabla de dos entradas, con
el motivo escrito encima. Unificarlo deja huérfana toda foto ya subida, y hay
una prueba que lo impide a propósito.

# ADR 0002 — Un módulo por tabla, que devuelve `Resultado` y no avisa

- **Fecha:** 1 de diciembre de 2026
- **Estado:** aceptada; aplicada al censo, al libro de asistencia, a los grupos,
  a los calendarios, a los monitores y a la agenda; queda el equipo
  (`profiles`) y lo que vive solo en componentes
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

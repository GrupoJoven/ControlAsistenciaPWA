# ADR 0002 — Un módulo por tabla, que devuelve `Resultado` y no avisa

- **Fecha:** 1 de diciembre de 2026
- **Estado:** aceptada; aplicada al censo, pendiente en las demás entidades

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

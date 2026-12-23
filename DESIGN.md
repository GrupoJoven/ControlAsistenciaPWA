---
name: "Control de Asistencia, Grupo Joven San Pascual Baylón"
description: "Hojas blancas sobre azul cielo, tinta negra y círculos de puntos"
colors:
  cielo: "#bbdcf3"
  cielo-suelo: "#ebf5fb"
  cielo-tenue: "#dbedf9"
  cielo-tinta: "#1d5c88"
  tinta: "#000000"
  papel: "#ffffff"
  texto: "#262626"
  suave: "#5c5c5c"
  campo: "#8c8c8c"
  punto: "#a9a9a9"
  linea: "#d9d9d6"
  olivo: "#47702b"
  olivo-tenue: "#e2edd8"
  olivo-tinta: "#3a5d22"
  llama: "#f5bd2b"
  llama-tenue: "#fff3cf"
  llama-tinta: "#6b4a00"
  baja: "#b3261e"
  baja-tenue: "#fbe9e7"
  baja-oscuro: "#8f1812"
typography:
  display:
    fontFamily: "Alegreya Sans, Gill Sans, Trebuchet MS, sans-serif"
    fontSize: "3.3rem"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Alegreya Sans, Gill Sans, Trebuchet MS, sans-serif"
    fontSize: "2.5rem"
    fontWeight: 900
    lineHeight: 1.05
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Alegreya Sans, Gill Sans, Trebuchet MS, sans-serif"
    fontSize: "1.4375rem"
    fontWeight: 800
    lineHeight: 1.15
  body:
    fontFamily: "Alegreya Sans, Gill Sans, Trebuchet MS, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.4
  label:
    fontFamily: "Alegreya Sans, Gill Sans, Trebuchet MS, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 700
    lineHeight: 1.3
rounded:
  lg: "10px"
  xl: "12px"
  2xl: "14px"
  3xl: "18px"
  full: "9999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.tinta}"
    textColor: "{colors.papel}"
    rounded: "{rounded.full}"
    padding: "8px 20px"
    height: "46px"
  button-primary-hover:
    backgroundColor: "{colors.texto}"
  button-secondary:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.full}"
    padding: "8px 20px"
    height: "46px"
  button-secondary-hover:
    backgroundColor: "{colors.cielo-tenue}"
  input:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.xl}"
    padding: "8px 16px"
  sheet:
    backgroundColor: "{colors.papel}"
    rounded: "{rounded.2xl}"
    padding: "24px"
  chip:
    backgroundColor: "{colors.cielo-tenue}"
    textColor: "{colors.cielo-tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  nav-item-active:
    backgroundColor: "{colors.cielo-tenue}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.lg}"
    padding: "6px 10px"
    height: "44px"
  attendance-present:
    backgroundColor: "{colors.olivo}"
    textColor: "{colors.papel}"
    rounded: "{rounded.full}"
    size: "52px"
  attendance-late:
    backgroundColor: "{colors.llama}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.full}"
    size: "52px"
  attendance-absent:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.suave}"
    rounded: "{rounded.full}"
    size: "52px"
---

# Design System: Control de Asistencia, Grupo Joven San Pascual Baylón

## Overview

**Creative North Star: "El cuaderno del catequista"**

La app se ve como un cuaderno de grupo: hojas blancas sobre azul cielo, escritas y dibujadas con tinta negra. La cabecera es la tapa, con el título en grande y, en el resumen, el dibujo de la cruz, la paloma y la mochila. Debajo van las hojas, con el contenido ordenado y sin adornos.

Lo cristiano está en el dibujo de la casa y en unos pocos signos, no en la decoración. Del círculo punteado del logo salen las marcas de asistencia, el anillo de los retratos y las líneas que separan filas. Ese es el rasgo propio, y todo lo demás calla a su alrededor.

El diseño evita el aspecto de empresa (paneles fríos y grises, tarjetas iguales llenas de cifras), lo religioso recargado (dorados, vidrieras, letra gótica, estampas) y cualquier texto o botón que cueste leer o pulsar en el móvil.

**Key Characteristics:**

- Franja azul arriba y hojas blancas debajo.
- Tinta negra para títulos, botones principales y dibujos.
- Círculos de puntos para la asistencia.
- Una sola letra, con pesos muy marcados.
- Sin sombras en la pantalla; solo se levantan los diálogos.

## Colors

Azul cielo y blanco con tinta negra; los demás colores solo aparecen cuando significan algo.

### Primary

- **Azul cielo** (`cielo`, #bbdcf3): la franja de la cabecera, su prolongación (`Banda`), el acceso y la pestaña activa del móvil. Es el color actual y un punto de partida: se pueden proponer otros tonos.
- **Cielo tenue** (`cielo-tenue`, #dbedf9): fila activa del menú, retratos sin foto, etiquetas y relleno de la gráfica.
- **Suelo** (`cielo-suelo`, #ebf5fb): el fondo sobre el que se apoyan las hojas.
- **Tinta azul** (`cielo-tinta`, #1d5c88): enlaces, iconos activos y la línea de la gráfica. Es el único azul que lleva texto.

### Secondary

- **Olivo** (`olivo`, #47702b; `olivo-tenue`, #e2edd8; `olivo-tinta`, #3a5d22): ha venido, asistencia buena.
- **Llama** (`llama`, #f5bd2b; `llama-tenue`, #fff3cf; `llama-tinta`, #6b4a00): ha llegado tarde, asistencia regular, avisos y curso pasado.
- **Baja** (`baja`, #b3261e; `baja-tenue`, #fbe9e7; `baja-oscuro`, #8f1812): asistencia baja, errores y borrar.

### Neutral

- **Tinta** (`tinta`, #000000): títulos, botón principal, contorno del secundario y foco.
- **Papel** (`papel`, #ffffff): hojas, campos, menú y diálogos.
- **Texto** (`texto`, #262626) y **suave** (`suave`, #5c5c5c): lectura corrida y datos secundarios.
- **Campo** (`campo`, #8c8c8c), **punto** (`punto`, #a9a9a9) y **línea** (`linea`, #d9d9d6): borde de los campos, círculo vacío y separadores.

### Named Rules

**The Color con Significado Rule.** Verde, amarillo y rojo quieren decir siempre lo mismo. No se usan para decorar ni para distinguir secciones.

**Excepción: los servicios de misa.** Marcados, cada uno lleva su color para distinguirlos de un vistazo, siempre con su letra: bandejas (B) en marrón (`marron`, #b45309), lecturas (L) en llama con letra negra y peticiones (P) en olivo. Están en `components/ui/coloresDeServicio.ts`.

**Dónde informa el color.** Siempre con palabras o un icono al lado:

- **Asistencia media:** el número, el anillo, cada mes de la gráfica y cada día del histórico («Vinieron 9 de 12») van en olivo, llama o baja con los mismos cortes.
- **Cifra de baja asistencia:** roja solo si hay alguien en ella; un cero va en negro.
- **Fechas de la agenda:** hoja amarilla y «Hoy» o «Mañana» si es inminente; gris y «Pasado» si ya fue.
- **Familias avisadas:** sobre con marca, en olivo, en la fila del niño.

**The Nombres Propios Rule.** El código nuevo usa `cielo`, `olivo`, `llama`, `baja` y los neutros con nombre. Las clases `indigo`, `violet`, `slate`, `emerald` o `amber` que quedan están redirigidas a esta paleta en `tailwind.config.js` y no dicen el color que pintan: `bg-indigo-600` es negro.

## Typography

**Display Font:** Alegreya Sans (con Gill Sans y Trebuchet MS de reserva)
**Body Font:** la misma

Una letra humanista, de trazo cercano a la mano, servida desde la propia app en los pesos 400, 500, 700, 800 y 900. Es de ojo pequeño, así que la escala sube un poco respecto a la de Tailwind. Las cifras van alineadas y de ancho fijo.

### Hierarchy

- **Display** (900, 2.1rem en móvil y 3.3rem en escritorio, 1): título del resumen. En el acceso crece con la pantalla, de 2.75rem a 5.75rem.
- **Headline** (900, 1.9rem en móvil y 2.5rem en escritorio, 1.05): título de cada pantalla.
- **Title** (800, de 1.1875rem a 1.6875rem, 1.12 a 1.25): títulos de hojas, diálogos y secciones.
- **Body** (500, 1rem, 1.4): texto general. Los subtítulos de la franja usan 1.0625rem y no pasan de 65 caracteres por línea.
- **Label** (700, 0.9375rem, 1.3): etiquetas de campo, cabeceras de tabla y datos menores. La barra inferior del móvil usa 0.875rem, el tamaño más pequeño de la app.
- **Cifras** (900, 2.4rem en móvil y 2.75rem en escritorio, 1): los números del resumen.

### Named Rules

**The Peso Antes que Tamaño Rule.** La jerarquía se marca con el peso (500, 700, 800, 900) antes que añadiendo tamaños nuevos.

**The Sin Mayúsculas Rule.** Etiquetas y botones se escriben en minúscula normal. Los nombres de personas salen en mayúsculas porque así se guardan, no por estilo.

## Layout

- **Escritorio (desde 1024px):** menú fijo de 288px a la izquierda y contenido con 40px a los lados y 32px arriba.
- **Móvil:** el menú se abre desde la izquierda, y abajo hay una barra fija con hasta cuatro accesos y «Menú». El contenido lleva 16px a los lados y 96px libres al final para que la barra no lo tape.
- **Franja:** la cabecera ocupa todo el ancho. `Banda` la prolonga con el subtítulo y los botones de la pantalla y tiene que ser lo primero que se pinte. `Cifras` se pega debajo como una tira blanca.
- **Ritmo:** 24px entre hojas; dentro de ellas, 16px en móvil y 24px en escritorio. Entre elementos, 8, 12 o 16px.
- **Cortes en uso:** sobre todo 640px (`sm`) y 1024px (`lg`).
- **Tablas de asistencia:** nombre a la izquierda y marcas centradas, con las mismas columnas en móvil.

## Elevation & Depth

La pantalla es plana. La profundidad sale de los tonos: suelo azul claro, hoja blanca y franja azul. `shadow-sm`, `shadow-md` y `shadow-lg` están anuladas en `tailwind.config.js`.

### Shadow Vocabulary

- **Diálogo** (`box-shadow: 0 18px 50px rgb(0 0 0 / .16)`): diálogos y paneles laterales, siempre sobre un velo oscuro.

### Named Rules

**The Hoja Plana Rule.** Una hoja de la pantalla no lleva sombra ni borde: se distingue porque es blanca sobre azul.

### Anchos y textos largos

- Un correo, un enlace o un apellido largo se parte antes que ensanchar la pantalla (`overflow-wrap` en `index.css`). Las rejillas llevan `grid-cols-1` en móvil.
- Los campos de fecha van sin aspecto nativo: Safari en el iPhone les da un ancho propio y se salían de la ficha.
- En pantallas táctiles los campos no bajan de 16px, o el iPhone amplía la página al tocarlos.
- Se comprueba a 320 y 390px.

## Shapes

- **Hojas:** esquinas suaves (14px); los diálogos llegan a 18px.
- **Campos:** 12px. Filas del menú y hojas de calendario: 10px.
- **Botones, etiquetas, retratos y marcas:** redondos del todo.
- **Línea de puntos** (3px, `linea`): separa filas y secciones con `puntos-entre` y `puntos-arriba`.
- **Dibujos:** tinta negra de trazo irregular, en `public/marca/` (`dibujo.svg`, `sello.svg`, `logo.svg`).

### Named Rules

**The Punto del Logo Rule.** Los puntos nacen del círculo del logo y se reservan para la asistencia, los retratos con porcentaje, la gráfica y los separadores.

## Components

### Buttons

Rotundos y fáciles de acertar con el pulgar.

- **Principal** (`boton-principal`): negro con letra blanca, 46px de alto como mínimo, 20px a los lados, peso 800. Al pasar el ratón, #262626.
- **De borrar** (`boton-peligro`): el que confirma algo que no se puede deshacer. Solo aparece dentro de un diálogo de confirmación.
- **Secundario** (`boton`): blanco con contorno negro de 2px por dentro. Al pasar el ratón, cielo tenue.
- **De icono:** círculo de 44px sin fondo, que se tiñe al pasar el ratón.
- **Estados:** foco con contorno negro de 3px separado 2px; desactivado al 50% de opacidad.

### Chips

- **Etiqueta:** cielo tenue con tinta azul, redonda, peso 700. Los estados usan los tonos tenues de olivo, llama y baja con su tinta.
- **Selector de vista:** pastillas en fila de 44px; la activa, negra con letra blanca.

### Cards / Containers

- **Hoja:** blanca, 14px de radio, sin sombra ni borde, con 16 a 24px de aire.
- **Lista dentro de una hoja:** filas separadas por la línea de puntos, no una tarjeta por fila.
- **Aviso:** fondo tenue de su color (`llama-tenue` o `baja-tenue`) y texto oscuro.

### Inputs / Fields

- **Reposo:** blanco, borde de 2px en `campo`, 12px de radio.
- **Foco:** contorno negro de 3px; en el acceso, además, borde negro.
- **Desactivado:** fondo azulado muy claro.
- **Clases:** `campo` para la caja y `etiqueta` para su nombre, unidos con `htmlFor` e `id`.
- **Etiqueta:** siempre visible encima. Solo los buscadores van sin ella, con `aria-label`.
- **En la franja:** los selectores y el buscador son pastillas blancas de 44px sin borde. El selector de curso se pone amarillo si se consulta un curso pasado.

### Diálogo

Una sola pieza para todos (`components/ui/Dialogo.tsx`): centrado o como panel lateral, con el foco dentro, Escape para cerrar y el foco de vuelta al terminar. `CabeceraDeDialogo` pone el título y el aspa. `DialogoDeConfirmacion` pregunta antes de borrar o enviar, y el botón repite la acción («Eliminar», «Enviar»), nunca «Aceptar».

### Carga y fallos

`EstadoDeCarga` ocupa la pantalla mientras llegan los datos o si no han podido llegar, para que nunca se vean ceros que no son ciertos. Los errores dicen qué no se ha podido hacer y qué hacer ahora (`src/app/mensajes.ts`); el detalle técnico va a la consola.

### Navigation

- **Título de la pantalla:** el mismo nombre que tiene en el menú. La pantalla no lo repite dentro.
- **Menú:** blanco, filas de 44px con icono; la activa, en cielo tenue, letra 800 e icono azul.
- **Barra inferior (solo móvil):** icono y nombre; el icono activo va sobre una pastilla azul cielo.

### Marca de asistencia

La pieza más usada (`MarcaAsistencia`). Un círculo de 52px, o de 44px en los historiales, con icono y texto. Vacío y punteado si falta, olivo si ha venido, llama y reloj si ha llegado tarde. Se encoge un poco al pulsarlo. «T» en vez de «Tarde» y «Cat.» son a propósito: la palabra entera no cabe bien en el móvil. Sin marcar cuenta como ausente en toda la app.

### Retrato

La foto o la inicial en un círculo (`Retrato`). Con porcentaje, lo rodea un anillo de 30 puntos que se llena según la asistencia. Los cortes de los niños son más de 80 y más de 50; los de los monitores, desde 80 y desde 60. El porcentaje se escribe siempre al lado. En la ficha la inicial usa `text-3xl` o `text-4xl`.

### Gráfica de participación

Un camino de puntos azules con una parada por mes y el porcentaje escrito (`GraficaParticipacion`). La cruz marca el último mes.

### Hoja de día

La fecha de un evento como una hoja de calendario de 54px, con el mes sobre azul cielo y el día en grande (`HojaDeDia`).

### Excepciones actuales

- **Felicitación a pantalla completa** (`BirthdaySplash`): confeti, degradados y colores propios, a propósito. No es modelo para otras pantallas.

## Do's and Don'ts

### Do:

- **Do** hacer botones y controles nuevos de 44px como mínimo; las marcas de asistencia, de 52px.
- **Do** acompañar cada color de estado con texto o icono: «Sí», «T», «No».
- **Do** usar las piezas de `components/ui/` y las clases `boton`, `boton-principal`, `campo` y `etiqueta` antes de crear otras.
- **Do** separar filas con la línea de puntos de 3px.
- **Do** respetar la preferencia de menos movimiento y limitar la animación a responder a una acción.

### Don't:

- **Don't** dar aspecto de empresa: paneles fríos y grises o rejillas de tarjetas iguales llenas de cifras.
- **Don't** recargar lo religioso con dorados, vidrieras, letra gótica o estampas.
- **Don't** poner texto o botones pequeños: el texto nuevo no baja de 0.9375rem.
- **Don't** poner sombra o borde a las hojas de la pantalla.
- **Don't** escribir texto sobre blanco en `cielo` ni en `llama`; usa `cielo-tinta` y `llama-tinta`.
- **Don't** animar la entrada de cada pantalla.

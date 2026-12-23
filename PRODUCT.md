# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Principal: el catequista con el móvil.** Pasa lista en el local o en misa, de
pie y con prisa. Cuando haya que elegir a quién favorecer, manda este uso.

**Secundarios:**

- **Coordinadores**, general o de una etapa: grupos, equipo, calendarios,
  agenda, correo con las familias e informes.
- **Coordinadores de camino:** catequistas que además consultan toda su etapa y
  llevan sus eventos y su propio correo, sin editar niños, grupos ni calendario.
- **Coordinadores de comunión y postcomunión:** gestionan monitores, días de
  actividad y reuniones; no tienen grupos ni niños en la app.

Las familias no entran en la app: reciben correos y su respuesta llega al buzón
de la coordinación.

## Product Purpose

Ahorrar gestión al equipo de catequesis de la parroquia de San Pascual Baylón
(Valencia): listas, correos, calendarios y archivos en un solo sitio, en vez de
hojas y chats sueltos. Va bien si el equipo dedica menos tiempo a gestionar.

## Positioning

Hecha a la medida de esta parroquia: sus cuatro etapas, cada una con su
calendario, la catequesis y la misa como partes de un mismo día, y permisos
según el papel de cada persona.

## Operating Context

- **Pasar lista** se hace sobre los días lectivos o de actividad de cada etapa,
  y también sobre eventos y reuniones.
- **El curso** va del 1 de septiembre al 31 de agosto y es la unidad de los
  porcentajes y los históricos. La promoción de curso solo se hace en agosto,
  septiembre u octubre.
- **El correo** sale de las cuentas de Gmail de la parroquia y se lee desde la
  app. Los envíos a familias van en copia oculta.
- **Los archivos** están en Google Drive y se consultan desde la app.

## Capabilities and Constraints

- PWA instalable, en español, hecha con React y Vite sobre Supabase. Los
  permisos se aplican en la base de datos (RLS), no en la pantalla.
- Funciones: asistencia de niños y de equipo, históricos, censo y grupos,
  servicios de misa, incidencias, calendarios, agenda, contacto con familias,
  correo, Drive, cumpleaños, avisos push e informe mensual con IA (Gemini).
- Sin conexión se ven los últimos datos guardados; hay cambios que no se pueden
  guardar hasta que vuelve.
- **Los textos y el vocabulario no se cambian sin pedirlo.** Los términos son
  los de [GLOSSARY.md](GLOSSARY.md).
- Las reglas de estructura del código están en [docs/adr](docs/adr) y las
  vigilan las pruebas.

## Brand Commitments

- Nombres en uso: «Grupo Joven» en el acceso, «San Pascual Baylón» en el menú y
  «Control de Asistencia» («Sanpas») al instalarla.
- Carácter pedido para la app: cercana, clara y cristiana.
- Dibujos del Grupo Joven en `public/marca/`.

## Evidence on Hand

- `GLOSSARY.md`: términos y reglas del dominio.
- `docs/contactar-familias.md`: cuentas y funcionamiento del correo.
- `docs/pruebas-manuales.html`: lo que las pruebas automáticas no alcanzan.
- No hay en el repositorio datos de uso, entrevistas ni medidas del tiempo
  ahorrado. No inventarlos.

## Product Principles

1. **Primero, pasar lista de pie.** Lo más usado por el catequista se hace con
   el móvil, deprisa y sin buscar.
2. **Quitar trabajo, no añadirlo.** Un cambio que obliga al equipo a rellenar o
   vigilar más cosas necesita un buen motivo.
3. **Los datos de los menores se protegen siempre.** Los de niños y familias son
   solo para quien tenga permiso, y no se envían a servicios ajenos nuevos sin
   aprobación.
4. **Una sola palabra para cada cosa.** La pantalla y el código usan los términos
   del glosario.

## Accessibility & Inclusion

Debe ser fácil para cualquier edad, también para personas poco habituadas a la
tecnología: texto legible, botones grandes y uso claro. No se ha fijado un nivel
formal de accesibilidad (WCAG).

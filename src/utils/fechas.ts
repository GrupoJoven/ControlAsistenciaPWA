/**
 * Una fecha de la base de datos, escrita como se dice aquí: "3 dic 2026".
 *
 * Se queda con el día y le pone las 12:00: `new Date("2026-12-03")` es la
 * medianoche en UTC, y en un dispositivo con la hora al oeste sería el día 2.
 */
export const fechaCorta = (fecha: unknown): string => {
  const dia = String(fecha ?? "").slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return dia;

  return new Date(`${dia}T12:00:00`).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

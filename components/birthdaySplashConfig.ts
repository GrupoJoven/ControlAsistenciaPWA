// components/birthdaySplashConfig.ts
// Felicitación especial de cumpleaños a pantalla completa (BirthdaySplash.tsx).
// Sale a todos los usuarios al abrir la app, antes del login, mientras la hora
// local del dispositivo esté entre `desde` y `hasta`.
//
// PARA FELICITAR A OTRO CATEQUISTA solo se toca este archivo y public/cumple/:
//   1. Copiar la foto (o las fotos) a public/cumple/ con un nombre sin espacios,
//      por ejemplo public/cumple/lucia.jpg, y borrar las de la felicitación
//      anterior, que si no se suben en cada despliegue sin servir para nada.
//   2. Cambiar BIRTHDAY_SPLASH abajo: nombre, fechas y fotos. `ancho` y `alto`
//      son los píxeles reales de cada foto (en Windows: clic derecho >
//      Propiedades > Detalles); con ellos se calcula cómo encajarlas.
//   3. Desplegar. Pasada la hora de `hasta` deja de salir sola; cuando se
//      quiera, se deja BIRTHDAY_SPLASH = null y se borran sus fotos.
//
// Con una sola foto sale grande en el centro (como la de Demi67); con dos o
// más, una al lado de otra y algo giradas (como la de La Glorii y Mateo).

export interface BirthdaySplashPhoto {
  /** Ruta servida desde public/, empezando por /cumple/... */
  src: string;
  alt: string;
  /** Píxeles reales de la imagen */
  ancho: number;
  alto: number;
  /** Alto relativo al hueco de las fotos: 1 (por defecto), 0.9, 0.8 o 0.7 */
  escala?: 1 | 0.9 | 0.8 | 0.7;
}

export interface BirthdaySplashConfig {
  /** Lo que sale en grande y de colores: "¡Feliz cumpleaños <nombre>!" */
  nombre: string;
  /** Hora local en formato AAAA-MM-DDTHH:MM. Se muestra desde esta hora... */
  desde: string;
  /** ...y deja de mostrarse a esta (incluso si ya estaba en pantalla). */
  hasta: string;
  fotos: BirthdaySplashPhoto[];
}

export const BIRTHDAY_SPLASH: BirthdaySplashConfig | null = {
  nombre: "Nacho",
  desde: "2026-12-12T00:00",
  hasta: "2026-12-12T23:59",
  fotos: [{ src: "/cumple/nacho-2.jpg", alt: "Nacho", ancho: 900, alto: 1600 }],
};

/** Una fecha AAAA-MM-DDTHH:MM sin zona se interpreta en la hora local. */
const parseLocal = (value: string): number => new Date(value).getTime();

/** Milisegundos que le quedan a la felicitación, o 0 si no toca mostrarla. */
export const birthdaySplashRemainingMs = (
  config: BirthdaySplashConfig | null,
  now: Date = new Date()
): number => {
  if (!config || config.fotos.length === 0) return 0;
  const start = parseLocal(config.desde);
  const end = parseLocal(config.hasta);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  const t = now.getTime();
  return t >= start && t < end ? end - t : 0;
};

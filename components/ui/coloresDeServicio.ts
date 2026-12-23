import type { TipoDeServicio } from "../../src/app/serviciosDeMisaMapeo";

/**
 * El color de cada servicio de misa cuando está marcado: bandejas en marrón,
 * lecturas en amarillo y peticiones en verde. Son distintos a propósito, para
 * reconocerlos de un vistazo; no significan bien, regular o mal.
 */
export const COLOR_DE_SERVICIO: Record<TipoDeServicio, string> = {
  B: "bg-marron text-white",
  L: "bg-llama text-black",
  P: "bg-olivo text-white",
};

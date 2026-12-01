import { supabase } from "./supabaseClient";

/**
 * La URL firmada de un fichero del bucket `media`, válida una hora.
 *
 * Vivía en src/app/loaders.ts, que es el módulo de lectura. Se ha sacado
 * porque también la necesitan los módulos de escritura, y dejarla allí los
 * obligaba a importar de loaders mientras loaders importa de ellos.
 *
 * Devuelve "" si no hay ruta o si la firma falla: una foto que no carga no es
 * motivo para romper la pantalla.
 */
export const signMediaUrl = async (path?: string | null): Promise<string> => {
  if (!path) return "";

  const { data, error } = await supabase.storage
    .from("media")
    .createSignedUrl(path, 60 * 60);

  if (error || !data?.signedUrl) return "";

  return data.signedUrl;
};

import { supabase } from "../lib/supabaseClient";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import { SchoolName } from "../types/app";


export const loadSchoolNames = async (): Promise<SchoolName[]> => {
  try {
    const { data, error } = await supabase
      .from("school_names")
      .select("id, name")
      .order("name", { ascending: true });

    if (error) throw error;

    const mapped: SchoolName[] = data ?? [];
    await saveOfflineData("schoolNames", mapped);

    return mapped;
  } catch (error) {
    console.warn(
      "No se pudieron cargar schoolNames desde Supabase, intentando offline",
      error
    );

    const cached = await getOfflineData<SchoolName[]>("schoolNames");
    return cached?.data ?? [];
  }
};

// `loadGroupsAndLinks` vivía aquí. Ahora es `leerGruposYVinculos` en
// src/app/grupos.ts, junto a las escrituras de las mismas dos tablas.

// ---------------------------------------------------------------------------
// El equipo ya no está aquí
//
// `loadProfiles` es ahora `leerEquipo` en src/app/equipo.ts, junto a las
// escrituras de la misma tabla y al mapeo de la fila, que estaba tres veces
// (aquí, en el arranque y en el login) y no coincidía.
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// La agenda ya no está aquí
//
// `loadEvents` es ahora `leerAgenda` en src/app/agenda.ts, junto a las
// escrituras de parish_events y parish_event_invitees, y al mapeo de la fila
// del evento, que estaba tres veces.
// ---------------------------------------------------------------------------

/** Lo que se guarda en la caché offline: una fila por etapa y día. */
// `loadClassDays` vivía aquí, y `loadMonitorActivityDays` más abajo. Eran la
// misma función copiada. Ahora las dos son `leerCalendarios` en
// src/app/calendarios.ts, junto a la escritura de las mismas dos tablas.

// Cargar estudiantes
// loadStudents vivía aquí. Ahora es `leerCenso` en src/app/censo.ts, junto a
// las escrituras de la misma tabla y al mapeo que las dos comparten.

// ---------------------------------------------------------------------------
// La asistencia ya no está aquí
//
// `cargarTodasLasFilas` (y su explicación de por qué las páginas van a lotes)
// se ha ido a src/app/paginado.ts, que es infraestructura y la usa cualquiera.
//
// `loadAttendance`, `loadAttendanceDateRange` y `loadMonitorAttendance` se han
// ido a src/app/libroDeAsistencia.ts, junto a las escrituras de las mismas
// tablas. Eran lecturas sueltas de unas tablas que escribían otros tres sitios.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Los monitores ya no están aquí
//
// `loadMonitors` es ahora `leerMonitores` en src/app/monitores.ts, junto a las
// nueve escrituras de la misma tabla y al mapeo que las tres compartían.
// ---------------------------------------------------------------------------

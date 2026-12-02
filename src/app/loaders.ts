import { supabase } from "../lib/supabaseClient";
import { signMediaUrl } from "../lib/media";
import { getOfflineData, saveOfflineData } from "../utils/offlineStorage";
import { SchoolName } from "../types/app";
import { User } from "../../types";
import type { Stage } from "../utils/stages";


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

export const loadProfiles = async (): Promise<User[]> => {
  let usersMapped: User[] = [];

  try {
    const { data: profData, error: profErr } = await supabase
      .from("profiles")
      .select("id, name, email, role, stage, birth_date, photo_path")
      .order("name", { ascending: true });

    if (profErr) throw profErr;

    usersMapped = await Promise.all(
      (profData ?? []).map(async (profile: any) => ({
        id: profile.id,
        name: profile.name ?? "",
        email: profile.email ?? "",
        role: profile.role,
        stage: (profile.stage as Stage | null) ?? null,
        birthDate: profile.birth_date ? String(profile.birth_date).slice(0, 10) : "",
        photo: await signMediaUrl(profile.photo_path),
        attendanceHistory: [],
      }))
    );
  } catch (error) {
    console.warn("No se pudieron cargar profiles desde Supabase, intentando offline", error);

    const cached = await getOfflineData<User[]>("users");
    usersMapped = cached?.data ?? [];
  }

  return usersMapped;
};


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

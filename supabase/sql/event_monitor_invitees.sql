-- ============================================================================
-- Monitores invitados a un evento específico
--
-- Los eventos específicos (event_invitees.sql) van dirigidos a una lista de
-- invitados, y esa lista son PERFILES de la app (parish_event_invitees). Los
-- monitores de comunión y de postcomunión no tienen perfil: viven en
-- public.monitors (monitors.sql). Así que a un evento específico no se les
-- podía invitar, y por tanto tampoco pasarles lista.
--
-- Este script añade la segunda lista, la de monitores:
--
--   parish_event_monitor_invitees(event_id, monitor_id)
--
-- Un evento específico puede tener invitados de las dos listas a la vez: unos
-- catequistas y unos monitores. Para los catequistas no cambia nada; a un
-- monitor el evento le aplica -- sale para pasarle lista y le cuenta en el
-- porcentaje si cuenta para la asistencia -- solo si está en esta lista.
--
-- Los monitores no reciben ningún aviso: no tienen usuario de la app.
--
-- Quién ve y quién gestiona:
--
--   - El evento y sus dos listas los gestiona quien gestiona el evento
--     (can_manage_event(), por su etapa): el coordinador global los crea con
--     stage 'all' y el de comunión o postcomunión con la suya.
--   - Para invitar a un monitor hace falta además poder gestionarlo
--     (can_manage_monitor()): el de comunión no puede invitar a los de
--     postcomunión.
--   - El coordinador de comunión VE un evento específico del global si invita
--     a algún monitor de comunión, y de esa lista ve solo los suyos. Es lo que
--     necesita para pasarles lista; editarlo o borrarlo sigue siendo del
--     global. La asistencia (monitor_attendance_events) ya la deja escribir
--     can_manage_monitor(), así que ahí no hay nada que cambiar.
--
-- Reglas que deben coincidir con src/utils/monitors.ts
-- (meetingAppliesToMonitor) y src/utils/stages.ts (isEventVisibleTo).
--
-- Orden de ejecución: después de event_invitees.sql y monitors.sql. No hace
-- falta volver a desplegar ninguna edge function.
--
-- La app aguanta que este fichero no se haya ejecutado todavía: si la tabla no
-- existe, lee la agenda sin ella y simplemente no deja invitar monitores (el
-- alta del evento fallaría al guardar la lista y se desharía).
-- ============================================================================


-- ============================================================================
-- 1. Tabla
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.parish_event_monitor_invitees (
  event_id   uuid NOT NULL REFERENCES public.parish_events(id) ON DELETE CASCADE,
  -- Borrar la ficha de un monitor borra sus invitaciones, igual que su
  -- asistencia (monitor_attendance_events también va en cascada).
  monitor_id uuid NOT NULL REFERENCES public.monitors(id)      ON DELETE CASCADE,
  PRIMARY KEY (event_id, monitor_id)
);

CREATE INDEX IF NOT EXISTS parish_event_monitor_invitees_monitor_idx
  ON public.parish_event_monitor_invitees (monitor_id);

ALTER TABLE public.parish_event_monitor_invitees ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.parish_event_monitor_invitees TO authenticated;


-- ============================================================================
-- 2. Función de apoyo
--
-- ¿Invita este evento a algún monitor que el usuario actual pueda gestionar?
-- SECURITY DEFINER para no depender de las políticas de las dos tablas que lee.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.manages_invited_monitor(_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.parish_event_monitor_invitees i
    JOIN public.monitors m ON m.id = i.monitor_id
    WHERE i.event_id = _event_id
      AND public.can_access_stage(m.stage)
  );
$$;


-- ============================================================================
-- 3. Políticas RLS
-- ============================================================================

-- Quien gestiona el evento ve la lista entera; quien gestiona a un monitor, su
-- invitación.
DROP POLICY IF EXISTS "parish_event_monitor_invitees_select_visible" ON public.parish_event_monitor_invitees;

CREATE POLICY "parish_event_monitor_invitees_select_visible"
  ON public.parish_event_monitor_invitees
  FOR SELECT
  TO authenticated
  USING (public.can_manage_event(event_id) OR public.can_manage_monitor(monitor_id));

DROP POLICY IF EXISTS "parish_event_monitor_invitees_manage" ON public.parish_event_monitor_invitees;

CREATE POLICY "parish_event_monitor_invitees_manage"
  ON public.parish_event_monitor_invitees
  FOR ALL
  TO authenticated
  USING (public.can_manage_event(event_id))
  WITH CHECK (public.can_manage_event(event_id) AND public.can_manage_monitor(monitor_id));

-- Se suma (PERMISSIVE) a parish_events_select_visible y a la de gestión: el
-- coordinador de una etapa de monitores ve los eventos a los que están
-- invitados sus monitores, para pasarles lista.
DROP POLICY IF EXISTS "parish_events_select_monitor_invitees" ON public.parish_events;

CREATE POLICY "parish_events_select_monitor_invitees"
  ON public.parish_events
  FOR SELECT
  TO authenticated
  USING (public.manages_invited_monitor(id));


-- ============================================================================
-- 4. Comprobación (opcional)
--
--   -- Eventos específicos con monitores invitados:
--   SELECT e.title, e.date, e.stage, m.stage AS etapa_monitor, m.name
--   FROM public.parish_event_monitor_invitees i
--   JOIN public.parish_events e ON e.id = i.event_id
--   JOIN public.monitors m      ON m.id = i.monitor_id
--   ORDER BY e.date, m.stage, m.name;
-- ============================================================================

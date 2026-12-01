-- ============================================================================
-- Audiencia de varios eventos de golpe
--
-- La regla de a quién va dirigido un evento ya existe en la base de datos:
-- profile_sees_event_row() (event_invitees.sql), que es la que aplica la RLS de
-- parish_events y la que manda. El problema es que responde por una pareja
-- (perfil, evento), y la edge function generate-monthly-report necesita la
-- respuesta para todos los catequistas y todos los eventos del curso. Llamarla
-- pareja a pareja serían cientos de viajes.
--
-- Hasta ahora esa edge function tenía su propia copia de la regla en
-- TypeScript (getProfileStageGrades, eventAppliesToStageGrades,
-- eventAppliesTo), y era MÁS DÉBIL que la de la app: miraba solo
-- counts_for_attendance y no filtraba por etapa, curso ni lista de invitados.
-- Es decir, el informe podía descontarle a un catequista de preconfirmación un
-- evento de confirmación, o uno específico al que no estaba invitado.
--
-- Esta función es la que le permite preguntar en una sola llamada, sin
-- reimplementar nada. Es el mismo movimiento que ya hace
-- send-push-notifications con profile_ids_for_stage().
--
-- Lo que NO hace: mirar counts_for_attendance. Son dos cosas distintas y
-- conviene no mezclarlas (ver GLOSSARY.md, "audiencia"): un evento puede contar
-- para la asistencia y no ir dirigido a ti, y al revés. La audiencia la decide
-- esto; si el evento cuenta o no, lo decide quien pregunta.
--
-- Orden de ejecución:
--   1. stages.sql, event_grades.sql, event_invitees.sql y monitors.sql, en ese
--      orden, que es el que ya documentan sus cabeceras. Esta función usa
--      profile_sees_event_row(), que sale de event_invitees.sql.
--   2. Este fichero.
--   3. Volver a desplegar la edge function generate-monthly-report, que a
--      partir de ahora llama a esta función. SI SE DESPLIEGA ANTES DE
--      EJECUTAR ESTO, el informe del equipo fallará con "Error cargando la
--      audiencia de los eventos".
--
-- No cambia el esquema, ni las políticas, ni ninguna función existente.
-- ============================================================================


-- ============================================================================
-- 1. La función
--
-- Se le pasan los dos conjuntos acotados (los eventos del curso y los
-- catequistas del ámbito) en vez de cruzar las tablas enteras: profiles por
-- parish_events con una llamada a profile_sees_event_row() por pareja se va de
-- las manos en cuanto crezca cualquiera de las dos.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.event_audience(
  p_event_ids   uuid[],
  p_profile_ids uuid[]
)
RETURNS TABLE(event_id uuid, profile_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT e.id AS event_id, p.id AS profile_id
  FROM public.parish_events e
  CROSS JOIN public.profiles p
  WHERE e.id = ANY (p_event_ids)
    AND p.id = ANY (p_profile_ids)
    AND public.profile_sees_event_row(p.id, e.id, e.stage, e.grade, e.invite_only);
$$;

COMMENT ON FUNCTION public.event_audience(uuid[], uuid[]) IS
  'Parejas (evento, perfil) de los eventos que van dirigidos a cada perfil, '
  'con la misma regla que la RLS (profile_sees_event_row). No mira '
  'counts_for_attendance: eso lo decide quien pregunta.';


-- ============================================================================
-- 2. Permisos
--
-- Solo la service_role: la usa una edge function con la clave de servicio.
-- Un usuario autenticado no la necesita, porque para saber qué eventos ve él
-- le basta con leer parish_events, que ya se lo filtra la RLS.
-- ============================================================================

REVOKE ALL ON FUNCTION public.event_audience(uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.event_audience(uuid[], uuid[]) TO service_role;


-- ============================================================================
-- 3. Comprobación
--
-- Qué eventos del curso en marcha le cuentan a cada catequista. Debe coincidir
-- con lo que cada uno ve en la agenda de la app.
-- ============================================================================

-- SELECT p.name AS catequista,
--        e.title AS evento,
--        e.date,
--        e.stage,
--        e.grade,
--        e.invite_only,
--        e.counts_for_attendance
-- FROM public.event_audience(
--        (SELECT array_agg(id) FROM public.parish_events
--          WHERE date >= date_trunc('year', now()) - interval '6 months'),
--        (SELECT array_agg(id) FROM public.profiles)
--      ) AS a
-- JOIN public.parish_events e ON e.id = a.event_id
-- JOIN public.profiles      p ON p.id = a.profile_id
-- ORDER BY p.name, e.date;

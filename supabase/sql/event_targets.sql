-- ============================================================================
-- Eventos de varias etapas
--
-- Hasta ahora un evento de etapa iba a UNA etapa y UN curso
-- (parish_events.stage y grade), con un comodín: stage = 'all', "ambas
-- etapas", que era preconfirmación y confirmación juntas y siempre para todos
-- los cursos (parish_events_grade_check). No se podía, por ejemplo, convocar a
-- 1º de preconfirmación y a los monitores de comunión en un solo evento.
--
-- Este script añade la lista de destinatarios:
--
--   parish_event_targets(event_id, stage, grade)
--
-- con una fila por etapa, cada una con su curso (0 = todos). Cómo se guarda un
-- evento (lo decide la app, src/app/agendaMapeo.ts, destinoDeEvento):
--
--   - una sola etapa                -> como siempre: stage y grade, sin filas.
--   - preconfirmación y confirmación,
--     las dos para todos los cursos -> como siempre: stage = 'all', sin filas.
--   - cualquier otra combinación    -> stage = 'all', grade = 0 y una fila por
--                                      etapa en esta tabla.
--
-- Así los eventos de antes no cambian, y la tabla solo tiene filas cuando hace
-- falta. En un evento con filas, stage = 'all' ya NO dice a quién va dirigido:
-- dice quién lo gestiona (can_manage_event_stage('all') = solo el coordinador
-- global, que es el único que puede elegir varias etapas). Es lo mismo que pasa
-- con los eventos específicos (event_invitees.sql).
--
-- La regla de a quién le aplica vive en profile_sees_event_row(), que es la
-- que usan la RLS de parish_events (can_see_event) y el informe mensual
-- (event_audience). Por eso basta con cambiarla aquí: con filas, le aplica a
-- quien encaje en ALGUNA de ellas con la regla de siempre de etapa y curso
-- (profile_sees_event).
--
-- Reglas que deben coincidir con src/utils/stages.ts (eventTargets,
-- eventAppliesToStageGrades) y src/utils/monitors.ts (meetingAppliesTo*).
--
-- Orden de ejecución: después de event_invitees.sql, monitors.sql y
-- event_monitor_invitees.sql. Después, volver a desplegar la edge function
-- send-push-notifications, que aprende a avisar a varias etapas a la vez
-- (sin desplegarla, un evento de varias etapas solo avisa a la primera).
-- ============================================================================


-- ============================================================================
-- 1. Tabla
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.parish_event_targets (
  event_id uuid     NOT NULL REFERENCES public.parish_events(id) ON DELETE CASCADE,
  stage    text     NOT NULL,
  grade    smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, stage)
);

ALTER TABLE public.parish_event_targets
  DROP CONSTRAINT IF EXISTS parish_event_targets_stage_check;

-- Etapas concretas: 'all' no tiene sentido aquí, se marcan las dos.
ALTER TABLE public.parish_event_targets
  ADD CONSTRAINT parish_event_targets_stage_check
  CHECK (stage IN ('preconfirmation', 'confirmation', 'communion', 'postcommunion'));

ALTER TABLE public.parish_event_targets
  DROP CONSTRAINT IF EXISTS parish_event_targets_grade_check;

-- Lo mismo que parish_events_grade_check: comunión y postcomunión no tienen
-- cursos.
ALTER TABLE public.parish_event_targets
  ADD CONSTRAINT parish_event_targets_grade_check
  CHECK (
    grade IN (0, 1, 2)
    AND (stage IN ('preconfirmation', 'confirmation') OR grade = 0)
  );

ALTER TABLE public.parish_event_targets ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.parish_event_targets TO authenticated;


-- ============================================================================
-- 2. A quién le aplica un evento
--
-- Sustituye a la de event_invitees.sql con un caso más en medio. La firma no
-- cambia, así que can_see_event() y event_audience() la siguen usando igual.
-- SECURITY DEFINER: lee parish_event_targets sin pasar por su política, que a
-- su vez pregunta por parish_events (y no debe dar la vuelta).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.profile_sees_event_row(
  _profile_id  uuid,
  _event_id    uuid,
  _stage       text,
  _grade       smallint,
  _invite_only boolean
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN coalesce(_invite_only, false)
      THEN public.profile_is_invited(_profile_id, _event_id)
    WHEN EXISTS (
      SELECT 1 FROM public.parish_event_targets t WHERE t.event_id = _event_id
    )
      THEN EXISTS (
        SELECT 1
        FROM public.parish_event_targets t
        WHERE t.event_id = _event_id
          AND public.profile_sees_event(_profile_id, t.stage, t.grade)
      )
    ELSE public.profile_sees_event(_profile_id, _stage, _grade)
  END;
$$;


-- ============================================================================
-- 3. Políticas RLS
-- ============================================================================

-- Los destinatarios de un evento los ve quien ve el evento. La subconsulta
-- pasa por la RLS de parish_events de quien pregunta, que es justo eso.
DROP POLICY IF EXISTS "parish_event_targets_select_visible" ON public.parish_event_targets;

CREATE POLICY "parish_event_targets_select_visible"
  ON public.parish_event_targets
  FOR SELECT
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.parish_events e WHERE e.id = event_id));

-- Y los cambia quien gestiona el evento.
DROP POLICY IF EXISTS "parish_event_targets_manage" ON public.parish_event_targets;

CREATE POLICY "parish_event_targets_manage"
  ON public.parish_event_targets
  FOR ALL
  TO authenticated
  USING (public.can_manage_event(event_id))
  WITH CHECK (public.can_manage_event(event_id));


-- ============================================================================
-- 4. Destinatarios de un aviso push de varias etapas
--
-- La edge function send-push-notifications preguntaba etapa a etapa con
-- profile_ids_for_stage(p_stage, p_grade). Para un evento de varias etapas
-- junta las respuestas ella misma, sin repetir a nadie (los coordinadores
-- globales salen en todas). No hace falta ninguna función nueva.
-- ============================================================================


-- ============================================================================
-- 5. Comprobación (opcional)
--
--   -- Eventos de varias etapas y sus destinatarios:
--   SELECT e.title, e.date, t.stage, t.grade
--   FROM public.parish_event_targets t
--   JOIN public.parish_events e ON e.id = t.event_id
--   ORDER BY e.date, t.stage;
--
--   -- A quién le aplica cada uno:
--   SELECT e.title, p.name
--   FROM public.parish_events e
--   CROSS JOIN public.profiles p
--   WHERE EXISTS (SELECT 1 FROM public.parish_event_targets t WHERE t.event_id = e.id)
--     AND public.profile_sees_event_row(p.id, e.id, e.stage, e.grade, e.invite_only)
--   ORDER BY e.date, p.name;
-- ============================================================================

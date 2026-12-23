-- ============================================================================
-- Borrar los informes de este mes hechos con el cálculo viejo de asistencia
--
-- Hasta la versión 44 de generate-monthly-report, el informe de niños dividía
-- por los días con registro de asistencia en vez de por los días lectivos del
-- curso: un niño que solo había venido 3 días de 7 salía con un 100% en vez
-- del 43% que muestra "Mis catecúmenos", y a quien tenía menos de 3 registros
-- se le dejaba fuera del ranking. El del equipo ponderaba catequesis y misa al
-- 50% en vez de 0,6 y 0,4, y contaba un retraso como presencia entera.
--
-- Esos informes se guardaron con texto válido, así que el candado del mes los
-- da por buenos y el botón «Generar Informe IA» sigue deshabilitado. Para
-- rehacerlos con las cifras buenas hay que borrar su fila.
--
-- El corte es el despliegue de la versión 44: 2026-11-24 12:20:08 UTC, las
-- 13:20:08 de Madrid. Lo generado antes lleva el cálculo viejo.
--
-- Solo se tocan los informes del MES EN CURSO, que son los únicos que el
-- candado bloquea y los únicos que tiene sentido rehacer: la función siempre
-- calcula desde el principio del curso hasta hoy, así que regenerar un mes
-- pasado no devolvería las cifras de aquel mes.
--
-- Orden de ejecución: cuando se quiera, y solo si se quiere rehacer el informe
-- de este mes. No cambia el esquema ni las políticas.
-- ============================================================================


-- ============================================================================
-- 1. Ver qué informes se van a borrar
--
-- La columna "modelo" dice con qué modelo de Gemini se generó: está vacía en
-- los anteriores a la versión 43, que todavía no lo anotaba.
-- ============================================================================
SELECT
  id,
  scope,
  scope_id,
  stage,
  report_type,
  month,
  generated_at AT TIME ZONE 'Europe/Madrid' AS generado_en_madrid,
  payload ->> 'model'                       AS modelo,
  left(payload ->> 'summary', 140)          AS resumen
FROM public.monthly_reports
WHERE month = to_char(now() AT TIME ZONE 'Europe/Madrid', 'YYYY-MM')
  AND generated_at < '2026-11-24 12:20:08+00'::timestamptz
ORDER BY generated_at DESC;


-- ============================================================================
-- 2. Borrarlos
--
-- Mismo WHERE que el SELECT de arriba: no toca los informes de meses
-- anteriores ni los que ya se hayan generado con el cálculo bueno.
-- ============================================================================
DELETE FROM public.monthly_reports
WHERE month = to_char(now() AT TIME ZONE 'Europe/Madrid', 'YYYY-MM')
  AND generated_at < '2026-11-24 12:20:08+00'::timestamptz;


-- ============================================================================
-- 3. Alternativa: borrar solo uno
--
-- Si solo interesa rehacer el de un grupo, se coge su id del SELECT y se
-- descomenta esto en lugar del DELETE de arriba.
-- ============================================================================
-- DELETE FROM public.monthly_reports
-- WHERE id = '00000000-0000-0000-0000-000000000000';

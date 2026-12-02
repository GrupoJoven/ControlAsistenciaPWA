-- ============================================================================
-- Las fotos del bucket `media`: quién puede ver cada una y quién cambiarla
--
-- Lo que hay ahora son cuatro políticas --SELECT, INSERT, UPDATE y DELETE--
-- llamadas "media_auth_all 1ps738_0" a "_3", y las cuatro dicen solo
-- `bucket_id = 'media'` para el rol `authenticated`. Ninguna mira la ruta ni el
-- papel de quien pide. Es decir: cualquiera que haya entrado en la app puede
-- leer, sobrescribir o borrar la foto de cualquier alumno, de cualquier
-- catequista y de cualquier monitor, saltándose la pantalla. Es la última regla
-- del proyecto que no está escrita en ninguna parte, y estaba anotada como
-- excepción explícita al ADR-0001 en la cabecera de `src/app/fotos.ts` y en el
-- ADR-0002.
--
-- La regla que se aplica aquí es la misma que ya usa
-- `student_public_access_select_policy.sql`, en sus dos mitades:
--
--   * **Ves la foto de quien puedes ver la ficha.** Para eso basta un EXISTS
--     contra la tabla: la RLS de `students`, `profiles` y `monitors` se evalúa
--     dentro, así que la visibilidad se hereda entera y no hay que repetir
--     aquí ni los grupos del catequista ni las etapas del coordinador. Si esas
--     políticas cambian, esta cambia con ellas sin tocarla.
--   * **Cambias la foto de quien puedes cambiar la ficha.** Esto NO se puede
--     hacer con un EXISTS, porque un EXISTS mira el permiso de lectura, y leer
--     y escribir no son lo mismo: un monitor con usuario de la app ve su propia
--     ficha (`monitors_self_access.sql`) y no puede editarla. Así que esta
--     mitad llama a las funciones que ya usan las políticas de cada tabla:
--     `can_access_student`, `can_manage_profile` y `can_manage_monitor`.
--
-- ## Las tres carpetas
--
--   students/<id>/photo.<ext>     la foto de un catecúmeno
--   profiles/<id>/avatar.<ext>    la de un catequista
--   monitors/<id>/avatar.<ext>    la de un monitor
--
-- Las monta `supabase/functions/_shared/fotos.ts`, que es el único sitio donde
-- están escritas, y `src/app/fotosMapeo.test.ts` comprueba que las tres
-- carpetas de este fichero son las mismas de ahí. El nombre del fichero
-- (`photo` o `avatar`) **no** se comprueba en la política a propósito: sería
-- una segunda copia de algo que la tanda del bucket acaba de dejar en un solo
-- sitio, y lo que ganaría es poco --quien ya puede escribir en la carpeta de
-- alguien podría meter un fichero con otro nombre dentro de esa misma
-- carpeta--.
--
-- Lo que sí deja de poderse es escribir **fuera** de las tres carpetas: una
-- ruta en la raíz del bucket, o con una primera carpeta que no sea una de las
-- tres, o con algo que no sea un UUID detrás, no la cubre ninguna política y
-- queda denegada.
--
-- ## Qué NO cambia
--
--   * **Las dos edge functions que borran fotos.** `promote-academic-year`
--     (las de los alumnos dados de baja) y `delete-user` (el avatar del
--     usuario que se borra) usan la clave de servicio, que se salta la RLS.
--     Siguen funcionando igual, y son las únicas que pueden limpiar una foto
--     cuya ficha ya no existe.
--   * **Nadie lee fotos sin identificarse.** No se añade nada para `anon`,
--     porque no hay ninguna pantalla que lo haga: lo único público del Storage
--     es el logo de los correos, y está en otro bucket (`email-assets`).
--   * **La URL firmada sigue valiendo una hora.** Lo que estas políticas
--     deciden es si se puede firmar; una URL ya firmada no vuelve a
--     comprobarse. Es como funciona el Storage y no lo cambia este fichero.
--
-- ## Las dos cosas que esto deja peor, dichas a propósito
--
--   1. **Una foto huérfana se vuelve inalcanzable.** Si se borra un alumno sin
--      borrarle la foto, su carpeta se queda en el bucket y ya no la ve ni la
--      borra nadie desde la app, porque la ficha no existe y el EXISTS falla.
--      Antes se podía limpiar a mano. Con la clave de servicio se sigue
--      pudiendo.
--   2. **Un coordinador de etapa no puede cambiar su propia foto, y un
--      catequista sí.** No es un invento de este fichero: es lo que dicen las
--      políticas de `profiles`, donde `profiles_self_update_limited` deja a
--      cualquiera actualizar su propia fila y `can_manage_profile` no deja a un
--      coordinador de etapa tocar a otro coordinador, ni a sí mismo. Aquí se
--      copia tal cual, para que el fichero y la fila no puedan contestar
--      cosas distintas. Hoy no se nota porque ninguna pantalla deja cambiar la
--      foto de uno mismo.
--
-- ## Orden de ejecución
--
--   1. stages.sql           (define can_access_student y can_manage_profile)
--   2. monitors.sql         (define can_manage_monitor)
--   3. Este fichero.
--
-- No hace falta volver a desplegar ninguna edge function.
--
-- **Hay que ejecutarlo como dueño de `storage.objects`.** En el editor SQL del
-- panel de Supabase funciona. Si `DROP POLICY` se queja del dueño, las mismas
-- cuatro políticas viejas se pueden quitar desde Storage → Policies, que es
-- donde se crearon.
-- ============================================================================


-- ============================================================================
-- 0. Antes de aplicar nada, dos consultas
-- ============================================================================
--
-- (a) Qué hay en el bucket. Las tres carpetas de abajo son las únicas que
--     seguirán siendo alcanzables desde la app: si sale cualquier otra cosa,
--     párate y mira qué es.
--
--     SELECT coalesce((storage.foldername(name))[1], '(raíz)') AS carpeta,
--            count(*) AS objetos
--     FROM storage.objects
--     WHERE bucket_id = 'media'
--     GROUP BY 1
--     ORDER BY 1;
--
-- (b) Cuántas de esas fotos son huérfanas, que son las que dejarán de
--     alcanzarse (punto 1 de la cabecera). Con la clave de servicio se
--     seguirán pudiendo borrar; si son muchas, quizá quieras limpiarlas antes.
--
--     SELECT o.name
--     FROM storage.objects o
--     WHERE o.bucket_id = 'media'
--       AND (storage.foldername(o.name))[2] ~*
--           '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
--       AND NOT EXISTS (
--         SELECT 1 FROM public.students  s WHERE s.id = ((storage.foldername(o.name))[2])::uuid
--         UNION ALL
--         SELECT 1 FROM public.profiles  p WHERE p.id = ((storage.foldername(o.name))[2])::uuid
--         UNION ALL
--         SELECT 1 FROM public.monitors  m WHERE m.id = ((storage.foldername(o.name))[2])::uuid
--       );
--
-- (c) Y las políticas que hay ahora, para reconocerlas antes de quitarlas:
--
--     SELECT policyname, cmd, roles, qual, with_check
--     FROM pg_policies
--     WHERE schemaname = 'storage' AND tablename = 'objects'
--     ORDER BY policyname;


-- ============================================================================
-- 1. De quién es una foto
--
-- Las tres funciones devuelven NULL si la ruta no tiene la forma esperada, y
-- entonces no la cubre ninguna política. El UUID se comprueba con una
-- expresión regular ANTES de convertirlo: un `::uuid` que falla no devuelve
-- falso, lanza, y una excepción dentro de una política rompe la consulta
-- entera.
-- ============================================================================

-- La carpeta de la ruta: 'students', 'profiles', 'monitors', o cualquier otra
-- cosa (que no estará cubierta).
CREATE OR REPLACE FUNCTION public.photo_folder(_name text)
RETURNS text
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
  SELECT (storage.foldername(_name))[1];
$$;

-- El id de la ficha a la que pertenece la foto, o NULL si no hay un UUID ahí.
CREATE OR REPLACE FUNCTION public.photo_owner_id(_name text)
RETURNS uuid
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
  SELECT CASE
    WHEN (storage.foldername(_name))[2] ~*
         '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN ((storage.foldername(_name))[2])::uuid
    ELSE NULL
  END;
$$;


-- ============================================================================
-- 2. Quién la ve, y quién la cambia
--
-- **Las dos van SIN `SECURITY DEFINER`, y eso es justo lo que las hace
-- funcionar.** Todas las funciones de apoyo del proyecto son DEFINER para
-- poder leer `profiles` sin caer en la RLS de `profiles`; estas dos tienen que
-- ser lo contrario, porque lo que hacen es *preguntar* por la RLS de la tabla.
-- Puestas como DEFINER, el EXISTS vería todas las filas y la política diría sí
-- a todo, que es exactamente lo que se viene a arreglar.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.can_see_photo(_name text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT CASE public.photo_folder(_name)
    WHEN 'students' THEN EXISTS (
      SELECT 1 FROM public.students s WHERE s.id = public.photo_owner_id(_name)
    )
    WHEN 'profiles' THEN EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = public.photo_owner_id(_name)
    )
    WHEN 'monitors' THEN EXISTS (
      SELECT 1 FROM public.monitors m WHERE m.id = public.photo_owner_id(_name)
    )
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_photo(_name text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN public.photo_owner_id(_name) IS NULL THEN false
    ELSE CASE public.photo_folder(_name)
      -- El catequista del grupo y el coordinador de la etapa, que son los dos
      -- que pueden escribir la fila de `students`.
      WHEN 'students' THEN
        public.can_access_student(public.photo_owner_id(_name))
      -- Lo que dicen las dos políticas de UPDATE de `profiles`: el coordinador
      -- que puede gestionar ese perfil, o uno mismo.
      WHEN 'profiles' THEN
        public.can_manage_profile(public.photo_owner_id(_name))
        OR public.photo_owner_id(_name) = auth.uid()
      -- Solo quien coordina su etapa. El propio monitor ve su ficha y no la
      -- edita, así que su foto tampoco.
      WHEN 'monitors' THEN
        public.can_manage_monitor(public.photo_owner_id(_name))
      ELSE false
    END
  END;
$$;


-- ============================================================================
-- 3. Las políticas nuevas
--
-- Van ANTES del DROP de las viejas a propósito: las políticas PERMISSIVE se
-- combinan con OR, así que mientras las viejas sigan puestas todo sigue
-- permitido y no hay ni un momento en que las fotos no se vean.
--
-- La subida de la app es un `upsert`, que es un PUT: necesita INSERT **y**
-- UPDATE. Las dos están.
-- ============================================================================

DROP POLICY IF EXISTS "media_photo_select" ON storage.objects;

CREATE POLICY "media_photo_select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'media' AND public.can_see_photo(name));

DROP POLICY IF EXISTS "media_photo_insert" ON storage.objects;

CREATE POLICY "media_photo_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'media' AND public.can_manage_photo(name));

DROP POLICY IF EXISTS "media_photo_update" ON storage.objects;

CREATE POLICY "media_photo_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'media' AND public.can_manage_photo(name))
  WITH CHECK (bucket_id = 'media' AND public.can_manage_photo(name));

DROP POLICY IF EXISTS "media_photo_delete" ON storage.objects;

CREATE POLICY "media_photo_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'media' AND public.can_manage_photo(name));


-- ============================================================================
-- 4. Fuera las cuatro viejas
--
-- Hasta aquí no se ha cerrado nada: esto es lo que lo cierra. Los nombres
-- llevan un espacio porque los puso el panel de Supabase, de ahí las comillas.
-- ============================================================================

DROP POLICY IF EXISTS "media_auth_all 1ps738_0" ON storage.objects;
DROP POLICY IF EXISTS "media_auth_all 1ps738_1" ON storage.objects;
DROP POLICY IF EXISTS "media_auth_all 1ps738_2" ON storage.objects;
DROP POLICY IF EXISTS "media_auth_all 1ps738_3" ON storage.objects;


-- ============================================================================
-- 5. Comprobación
--
-- (a) Que han quedado las cuatro nuevas y ninguna vieja:
--
--     SELECT policyname, cmd
--     FROM pg_policies
--     WHERE schemaname = 'storage' AND tablename = 'objects'
--       AND policyname LIKE 'media%'
--     ORDER BY policyname;
--
-- (b) Suplantando a un catequista, qué fotos ve. Tiene que ver las de los
--     alumnos de sus grupos y las de los perfiles de su etapa, y ninguna más.
--     Cambia el uuid por el de un catequista de verdad.
--
--     BEGIN;
--     SET LOCAL ROLE authenticated;
--     SELECT set_config('request.jwt.claims',
--       '{"sub":"<uuid-del-catequista>","role":"authenticated"}', true);
--     SELECT name, public.can_see_photo(name) AS la_ve,
--                  public.can_manage_photo(name) AS la_cambia
--     FROM storage.objects
--     WHERE bucket_id = 'media'
--     ORDER BY name;
--     ROLLBACK;
--
-- (c) Y lo mismo con un coordinador de etapa: tiene que ver todo lo de su
--     etapa y nada de la otra.
--
-- (d) En la app, el bloque 12 de docs/pruebas-manuales.html entero. Las tres
--     que más importan aquí son la c77 (que una foto subida antes siga
--     saliendo), la c84 (que un catequista siga viéndolas) y la c85 (que un
--     catequista siga pudiendo subirlas y quitarlas).
--
-- (e) Y cuando todo cuadre, volver a exportar supabase/dump/db_dump.json con
--     dump_security_objects.sql: ese volcado sí incluye el esquema `storage`,
--     así que estas cuatro políticas quedarán dentro y el repo dejará de
--     enseñar las viejas.


-- ============================================================================
-- 6. Vuelta atrás
--
-- Si algo no sale, esto deja el bucket como estaba. **Abre otra vez el agujero
-- entero**, así que es para salir del paso mientras se averigua qué falla, no
-- para quedarse.
--
--   DROP POLICY IF EXISTS "media_photo_select" ON storage.objects;
--   DROP POLICY IF EXISTS "media_photo_insert" ON storage.objects;
--   DROP POLICY IF EXISTS "media_photo_update" ON storage.objects;
--   DROP POLICY IF EXISTS "media_photo_delete" ON storage.objects;
--
--   CREATE POLICY "media_auth_all 1ps738_0" ON storage.objects
--     FOR SELECT TO authenticated USING (bucket_id = 'media');
--   CREATE POLICY "media_auth_all 1ps738_1" ON storage.objects
--     FOR INSERT TO authenticated WITH CHECK (bucket_id = 'media');
--   CREATE POLICY "media_auth_all 1ps738_2" ON storage.objects
--     FOR UPDATE TO authenticated USING (bucket_id = 'media');
--   CREATE POLICY "media_auth_all 1ps738_3" ON storage.objects
--     FOR DELETE TO authenticated USING (bucket_id = 'media');
-- ============================================================================

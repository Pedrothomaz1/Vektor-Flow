ALTER TABLE public.initiatives ADD COLUMN archived boolean NOT NULL DEFAULT false;
CREATE INDEX initiatives_archived_created_id_idx ON public.initiatives(archived, created_at, id);
CREATE OR REPLACE FUNCTION public.set_initiatives_archived(_ids uuid[], _archived boolean) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE expected integer; affected integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'É necessário entrar no sistema.'; END IF;
  IF _archived IS NULL OR _ids IS NULL OR array_length(_ids, 1) IS NULL OR array_position(_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'Selecione ao menos uma iniciativa válida.';
  END IF;
  SELECT count(DISTINCT id) INTO expected FROM unnest(_ids) AS ids(id);
  UPDATE public.initiatives SET archived = _archived
  WHERE id = ANY(_ids) AND public.user_can_see_bu(auth.uid(), business_unit_id);
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> expected THEN
    RAISE EXCEPTION 'Uma ou mais iniciativas não estão disponíveis ou não permitem esta alteração. Nenhuma iniciativa foi alterada.';
  END IF;
  RETURN affected;
END;
$$;
REVOKE ALL ON FUNCTION public.set_initiatives_archived(uuid[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_initiatives_archived(uuid[], boolean) TO authenticated;
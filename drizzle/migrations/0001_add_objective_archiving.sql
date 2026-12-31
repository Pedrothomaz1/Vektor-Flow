ALTER TABLE public.objectives ADD COLUMN archived boolean NOT NULL DEFAULT false;
CREATE INDEX objectives_cycle_archived_idx ON public.objectives(cycle_id, archived, created_at, id);
CREATE OR REPLACE FUNCTION public.guard_objective_archiving() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.archived IS DISTINCT FROM NEW.archived THEN
    IF auth.uid() IS NULL OR NOT public.user_can_see_bu(auth.uid(), OLD.business_unit_id) OR NOT (OLD.owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'okr_master')) THEN
      RAISE EXCEPTION 'Você não tem permissão para arquivar ou restaurar este objetivo.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.cycles WHERE id = OLD.cycle_id AND locked) AND NOT EXISTS (SELECT 1 FROM public.change_requests WHERE objective_id = OLD.id AND status = 'approved' AND expires_at > now()) THEN
      RAISE EXCEPTION 'Ciclo travado: solicite aprovação para arquivar ou restaurar.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_objective_archiving BEFORE UPDATE OF archived ON public.objectives FOR EACH ROW EXECUTE FUNCTION public.guard_objective_archiving();
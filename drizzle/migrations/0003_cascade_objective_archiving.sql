CREATE OR REPLACE FUNCTION public.guard_objective_archiving() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  allowed_by_parent boolean := false;
BEGIN
  IF OLD.archived IS DISTINCT FROM NEW.archived THEN
    IF NEW.archived THEN
      -- A cascading archive may be authorized by an archived ancestor owned by
      -- the caller. Only a contiguous archived ancestry qualifies; restoration
      -- never inherits this authorization.
      WITH RECURSIVE ancestors AS (
        SELECT o.id, o.parent_objective_id, o.owner_id, o.business_unit_id
        FROM public.objectives o
        WHERE o.id = OLD.parent_objective_id AND o.archived
        UNION
        SELECT o.id, o.parent_objective_id, o.owner_id, o.business_unit_id
        FROM public.objectives o JOIN ancestors a ON o.id = a.parent_objective_id
        WHERE o.archived
      )
      SELECT EXISTS (
        SELECT 1 FROM ancestors a
        WHERE a.owner_id = auth.uid()
          AND public.user_can_see_bu(auth.uid(), a.business_unit_id)
      ) INTO allowed_by_parent;
    END IF;
    IF auth.uid() IS NULL
       OR NOT public.user_can_see_bu(auth.uid(), OLD.business_unit_id)
       OR NOT (OLD.owner_id = auth.uid()
               OR public.has_role(auth.uid(), 'admin')
               OR public.has_role(auth.uid(), 'okr_master')
               OR allowed_by_parent) THEN
      RAISE EXCEPTION 'Você não tem permissão para arquivar ou restaurar este objetivo.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.cycles WHERE id = OLD.cycle_id AND locked)
       AND NOT EXISTS (SELECT 1 FROM public.change_requests
                       WHERE objective_id = OLD.id AND status = 'approved' AND expires_at > now()) THEN
      RAISE EXCEPTION 'Ciclo travado: solicite aprovação para arquivar ou restaurar.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.cascade_objective_archiving() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Only archive cascades. Every descendant still passes the guard above,
  -- so any denied BU or locked cycle rolls back the complete operation.
  -- Updating already archived children also reaches older active descendants.
  UPDATE public.objectives SET archived = true
  WHERE parent_objective_id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.cascade_objective_archiving() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cascade_objective_archiving
AFTER UPDATE OF archived ON public.objectives
FOR EACH ROW WHEN (NEW.archived = true)
EXECUTE FUNCTION public.cascade_objective_archiving();

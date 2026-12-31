-- Permissões: usuários veem os próprios papéis; administradores veem todos.
DROP POLICY IF EXISTS "Authenticated can view role_permissions" ON public.role_permissions;
CREATE POLICY "Authenticated can view role_permissions"
  ON public.role_permissions
  FOR SELECT
  TO authenticated
  USING (
    public.has_role((select auth.uid()), 'admin'::app_role)
    OR role_permissions.role IN (
      SELECT ur.role
      FROM public.user_roles ur
      WHERE ur.user_id = (select auth.uid())
    )
  );

-- Vínculos: ambos os objetivos precisam estar visíveis ao usuário.
DROP POLICY IF EXISTS "Authenticated can view okr_links" ON public.okr_links;
CREATE POLICY "Authenticated can view okr_links"
  ON public.okr_links
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.objectives o
      WHERE o.id = okr_links.from_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.objectives o
      WHERE o.id = okr_links.to_id
    )
  );

-- Colaboradores: herdam a visibilidade do objetivo.
DROP POLICY IF EXISTS "Authenticated can view okr_collaborators" ON public.okr_collaborators;
CREATE POLICY "Authenticated can view okr_collaborators"
  ON public.okr_collaborators
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.objectives o
      WHERE o.id = okr_collaborators.objective_id
    )
  );

-- Comentários: herdam a visibilidade do registro de atividade.
DROP POLICY IF EXISTS "Authenticated can view activity_comments" ON public.activity_comments;
CREATE POLICY "Authenticated can view activity_comments"
  ON public.activity_comments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.audit_logs al
      WHERE al.id = activity_comments.audit_log_id
    )
  );

-- Reações: somente em registros de atividade visíveis ao usuário.
DROP POLICY IF EXISTS "Authenticated can view reactions" ON public.feed_reactions;
CREATE POLICY "Authenticated can view reactions"
  ON public.feed_reactions
  FOR SELECT
  TO authenticated
  USING (
    feed_reactions.entity_type = 'audit_log'
    AND EXISTS (
      SELECT 1
      FROM public.audit_logs al
      WHERE al.id = feed_reactions.entity_id
    )
  );
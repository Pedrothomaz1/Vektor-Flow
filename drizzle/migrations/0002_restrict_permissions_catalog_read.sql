ALTER POLICY "Authenticated can view permissions" ON public.permissions
USING (
  public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
  OR EXISTS (
    SELECT 1
    FROM public.role_permissions rp
    JOIN public.user_roles ur ON ur.role = rp.role
    WHERE rp.permission_id = permissions.id
      AND ur.user_id = (SELECT auth.uid())
  )
);
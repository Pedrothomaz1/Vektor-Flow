import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface Initiative {
  id: string;
  date: string;
  canal: string;
  unit: string;
  dre_line: string;
  action: string;
  owner_id: string;
  deadline: string;
  status: string;
  expected_impact: string | null;
  measurement_unit: string;
  target_value: number;
  current_value: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  business_unit_id: string | null;
  archived: boolean;
}

export type InitiativeInsert = Omit<Initiative, "id" | "created_at" | "updated_at" | "archived">;
export type InitiativeUpdate = Partial<Omit<Initiative, "id" | "created_at" | "updated_at">>;

export function useInitiatives(archived = false) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["initiatives", user?.id, archived],
    queryFn: async () => {
      const all: Initiative[] = [];
      for (;;) {
      const { data, error } = await supabase
        .from("initiatives" as any)
        .select("*")
        .eq("archived", archived)
        .order("created_at", { ascending: false }).order("id")
        .range(all.length, all.length + 499);
      if (error) throw error;
      if (!data?.length) break;
      all.push(...data as unknown as Initiative[]);
      }
      return all;
    },
    enabled: !!user,
  });

  const createMutation = useMutation({
    mutationFn: async (initiative: InitiativeInsert) => {
      const { data, error } = await supabase
        .from("initiatives" as any)
        .insert(initiative as any)
        .select()
        .single();
      if (error) throw error;
      return data as unknown as Initiative;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["initiatives"] }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...updates }: InitiativeUpdate & { id: string }) => {
      const { data, error } = await supabase
        .from("initiatives" as any)
        .update(updates as any)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data as unknown as Initiative;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["initiatives"] }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("initiatives" as any)
        .delete()
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["initiatives"] }),
  });

  const archiveMutation = useMutation({
    mutationFn: async ({ ids, archived }: { ids: string[]; archived: boolean }) => {
      if (!user) throw new Error("É necessário entrar no sistema.");
      if (!ids.length) throw new Error("Selecione ao menos uma iniciativa.");
      const { data, error } = await supabase.rpc("set_initiatives_archived", {
        _ids: [...new Set(ids)], _archived: archived,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await Promise.all(["initiatives", "activity-feed"].map(key =>
        queryClient.invalidateQueries({ queryKey: [key] })));
    },
  });

  return {
    initiatives: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    createInitiative: createMutation.mutateAsync,
    updateInitiative: updateMutation.mutateAsync,
    deleteInitiative: deleteMutation.mutateAsync,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
    setArchived: archiveMutation.mutateAsync,
    isArchiving: archiveMutation.isPending,
  };
}

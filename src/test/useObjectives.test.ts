import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

const mockSelect = vi.fn();
const mockEq = vi.fn();
const mockOrder = vi.fn();
const mockInsert = vi.fn();
const mockSingle = vi.fn();
const mockUpdate = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn(() => ({
      select: mockSelect,
      insert: mockInsert,
      update: mockUpdate,
      delete: vi.fn(() => ({ eq: mockEq })),
    })),
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: vi.fn(() => ({ user: null })),
}));

import { useObjectives } from "@/hooks/useObjectives";
import { useAuth } from "@/hooks/useAuth";

function createWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
}

describe("useObjectives", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    (useAuth as any).mockReturnValue({ user: null });
    mockOrder.mockReturnValue({ order: vi.fn().mockResolvedValue({ data: [], error: null }) });
    mockEq.mockReturnValue({ eq: mockEq, order: mockOrder, select: mockSelect });
    mockSelect.mockReturnValue({ eq: mockEq, single: mockSingle });
    mockUpdate.mockReturnValue({ eq: mockEq });
  });

  it("returns empty array when cycleId is undefined", async () => {
    const { result } = renderHook(() => useObjectives(undefined), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.objectives).toEqual([]);
  });

  it("maps owner_name and kr_count from response", async () => {
    const mockData = [
      {
        id: "obj-1",
        title: "Test",
        profiles: { full_name: "Maria", avatar_url: null },
        key_results: [{ id: "kr-1" }, { id: "kr-2" }],
        status: "on_track",
        progress: 50,
      },
    ];

    mockOrder.mockReturnValue({ order: vi.fn().mockResolvedValue({ data: mockData, error: null }) });
    mockSelect.mockReturnValue({ eq: mockEq });

    const { result } = renderHook(() => useObjectives("cycle-1"), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.objectives[0]?.owner_name).toBe("Maria");
    expect(result.current.objectives[0]?.kr_count).toBe(2);
  });

  it("excludes archived objectives by default", async () => {
    const { result } = renderHook(() => useObjectives("cycle-1"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockEq).toHaveBeenCalledWith("archived", false);
  });

  it("queries archived objectives for history", async () => {
    const { result } = renderHook(() => useObjectives("cycle-1", true), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockEq).toHaveBeenCalledWith("archived", true);
  });

  it("allows detail management to read both active and archived objectives", async () => {
    const { result } = renderHook(() => useObjectives("cycle-1", "all"), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockEq).not.toHaveBeenCalledWith("archived", expect.anything());
  });

  it.each([true, false])("sets archived=%s without changing KRs or historical progress", async (archived) => {
    (useAuth as any).mockReturnValue({ user: { id: "user-123" } });
    mockSingle.mockResolvedValue({ data: { id: "obj-1", archived, progress: 80 }, error: null });
    const { result } = renderHook(() => useObjectives("cycle-1"), { wrapper: createWrapper() });
    await result.current.setArchived.mutateAsync({ id: "obj-1", archived });
    expect(mockUpdate).toHaveBeenCalledWith({ archived });
    expect(mockEq).toHaveBeenCalledWith("id", "obj-1");
  });

  it("requires sign-in to archive", async () => {
    const { result } = renderHook(() => useObjectives("cycle-1"), { wrapper: createWrapper() });
    await expect(result.current.setArchived.mutateAsync({ id: "obj-1", archived: true })).rejects.toThrow("Not authenticated");
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("surfaces archive permission failures", async () => {
    (useAuth as any).mockReturnValue({ user: { id: "user-123" } });
    mockSingle.mockResolvedValue({ data: null, error: new Error("Ciclo travado") });
    const { result } = renderHook(() => useObjectives("cycle-1"), { wrapper: createWrapper() });
    await expect(result.current.setArchived.mutateAsync({ id: "obj-1", archived: true })).rejects.toThrow("Ciclo travado");
  });

  it("createObjective throws when not authenticated", async () => {
    (useAuth as any).mockReturnValue({ user: null });

    const { result } = renderHook(() => useObjectives("cycle-1"), { wrapper: createWrapper() });

    await expect(
      result.current.createObjective.mutateAsync({
        title: "Test",
        cycle_id: "cycle-1",
      })
    ).rejects.toThrow("Not authenticated");
  });

  it("createObjective uses user.id as fallback owner_id", async () => {
    (useAuth as any).mockReturnValue({ user: { id: "user-123" } });
    mockSingle.mockResolvedValue({ data: { id: "obj-new" }, error: null });
    mockSelect.mockReturnValue({ single: mockSingle });
    mockInsert.mockReturnValue({ select: mockSelect });

    const { result } = renderHook(() => useObjectives("cycle-1"), { wrapper: createWrapper() });

    await result.current.createObjective.mutateAsync({
      title: "New Obj",
      cycle_id: "cycle-1",
    });

    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ owner_id: "user-123" })
    );
  });
});

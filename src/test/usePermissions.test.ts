import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const { from, useAuth } = vi.hoisted(() => ({ from: vi.fn(), useAuth: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth }));
import { usePermissions } from "@/hooks/usePermissions";

function wrapper({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }));
  return React.createElement(QueryClientProvider, { client }, children);
}

describe("usePermissions with a role-scoped catalog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuth.mockReturnValue({ user: { id: "member-user" } });
  });

  it("keeps assigned permissions available without granting unrelated permissions", async () => {
    const eq = vi.fn().mockResolvedValue({ data: [{ role: "member" }], error: null });
    const roleIn = vi.fn().mockResolvedValue({ data: [{ permission_id: "checkin-id" }], error: null });
    const permissionIn = vi.fn().mockResolvedValue({ data: [{ key: "kr.checkin_any" }], error: null });
    from.mockImplementation((table: string) => ({
      select: vi.fn().mockReturnValue(table === "user_roles" ? { eq } : {
        in: table === "role_permissions" ? roleIn : permissionIn,
      }),
    }));
    const { result } = renderHook(() => usePermissions(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(eq).toHaveBeenCalledWith("user_id", "member-user");
    expect(roleIn).toHaveBeenCalledWith("role", ["member"]);
    expect(permissionIn).toHaveBeenCalledWith("id", ["checkin-id"]);
    expect(result.current.can("kr.checkin_any")).toBe(true);
    expect(result.current.can("users.manage_roles")).toBe(false);
  });

  it("grants nothing when the user's roles have no assigned permissions", async () => {
    from.mockImplementation((table: string) => ({ select: vi.fn().mockReturnValue(
      table === "user_roles"
        ? { eq: vi.fn().mockResolvedValue({ data: [{ role: "member" }], error: null }) }
        : { in: vi.fn().mockResolvedValue({ data: [], error: null }) },
    ) }));
    const { result } = renderHook(() => usePermissions(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.permissions).toEqual([]);
    expect(result.current.can("users.manage_roles")).toBe(false);
    expect(from).not.toHaveBeenCalledWith("permissions");
  });

  it("does not query the catalog without a signed-in user", () => {
    useAuth.mockReturnValue({ user: null });
    const { result } = renderHook(() => usePermissions(), { wrapper });
    expect(result.current.permissions).toEqual([]);
    expect(result.current.can("users.manage_roles")).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });
});
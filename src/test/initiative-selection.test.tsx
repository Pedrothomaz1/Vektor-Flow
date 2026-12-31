import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { setArchived, useInitiatives } = vi.hoisted(() => ({ setArchived: vi.fn(), useInitiatives: vi.fn() }));
vi.mock("@/hooks/useInitiatives", () => ({ useInitiatives }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ can: () => false }) }));
vi.mock("@/hooks/useProfiles", () => ({ useProfiles: () => ({ data: [] }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/common/BUFilter", () => ({ BUFilter: () => null }));
vi.mock("@/components/common/BUBadge", () => ({ BUBadge: () => null }));
vi.mock("@/pages/initiatives/InitiativeForm", () => ({ default: () => null }));
vi.mock("@/components/initiatives/InitiativeTimeline", () => ({ default: () => null }));
vi.mock("@/components/initiatives/InlineProgress", () => ({ default: () => null }));
import InitiativesList from "@/pages/initiatives/InitiativesList";

describe("initiative selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setArchived.mockResolvedValue(2);
    useInitiatives.mockReturnValue({
      initiatives: [
        { id: "a", action: "Ação A", owner_id: "me" },
        { id: "b", action: "Ação B", owner_id: "me" },
        { id: "c", action: "Ação C", owner_id: "other" },
      ].map(i => ({ ...i, date: "2026-12-01", deadline: "2027-01-10", unit: "Loja", dre_line: "Receita", current_value: 0, target_value: 100, measurement_unit: "%" })),
      isLoading: false, isArchiving: false, setArchived,
    });
  });
  afterEach(cleanup);
  function open(path = "/initiatives") {
    render(<MemoryRouter initialEntries={[path]}><InitiativesList /></MemoryRouter>);
  }
  it("selects all editable initiatives and archives only those IDs after confirmation", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar todas" }));
    expect(screen.getByRole("checkbox", { name: "Selecionar iniciativa: Ação A" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Selecionar iniciativa: Ação B" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Selecionar iniciativa: Ação C" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Arquivar selecionadas" }));
    expect(setArchived).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar arquivamento" }));
    await waitFor(() => expect(setArchived).toHaveBeenCalledWith({ ids: ["a", "b"], archived: true }));
  });
  it("lets the user clear all selections", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Selecionar todas" }));
    fireEvent.click(screen.getByRole("button", { name: "Desmarcar todas" }));
    expect(screen.getByRole("button", { name: "Arquivar selecionadas" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Selecionar iniciativa: Ação A" })).not.toBeChecked();
  });
  it("restores selected archived initiatives", async () => {
    open("/initiatives?exibir=arquivadas");
    expect(useInitiatives).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar iniciativa: Ação B" }));
    fireEvent.click(screen.getByRole("button", { name: "Restaurar selecionadas" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar restauração" }));
    await waitFor(() => expect(setArchived).toHaveBeenCalledWith({ ids: ["b"], archived: false }));
  });
});
import { useState, useEffect } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Calendar, Lock } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useCycles, useCycleQuarters } from "@/hooks/useCycles";
import { PeriodFilter } from "@/components/cycles/PeriodFilter";

import { useOKRTree } from "@/hooks/useOKRTree";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ObjectivesList } from "@/pages/objectives/ObjectivesList";
import { OKROrgChart } from "@/components/okr/OKROrgChart";

import { CycleApprovalCard } from "@/components/cycles/CycleApprovalCard";
import { ExportReportDialog } from "@/components/reports/ExportReportDialog";

const statusLabel: Record<string, string> = {
  draft: "Rascunho",
  active: "Ativo",
  closed: "Encerrado",
  archived: "Arquivado",
  pending_approval: "Aguardando Aprovação",
};

const statusBadge = (status: string) => {
  switch (status) {
    case "active": return "badge-success";
    case "draft": return "badge-info";
    case "closed": return "badge-warning";
    case "archived": return "badge-destructive";
    case "pending_approval": return "badge-warning";
    default: return "badge-info";
  }
};

export default function CycleDetail() {
  const [searchParams, setSearchParams] = useSearchParams();
  const archived = searchParams.get("okrs") === "archived";
  const { id } = useParams<{ id: string }>();
  const { cycles, isLoading } = useCycles();
  const cycle = cycles.find((c) => c.id === id);
  const { root, quarters } = useCycleQuarters(id);
  const availableIds = [root?.id, ...quarters.map((q) => q.id)].filter(Boolean) as string[];
  const [periods, setPeriods] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);

  // Ciclo anual: seleciona ano + quarters; quarter: apenas o próprio quarter
  const isQuarter = !!cycle?.parent_cycle_id;
  useEffect(() => {
    if (touched || !cycle) return;
    setPeriods(isQuarter ? [cycle.id] : availableIds);
  }, [cycle?.id, isQuarter, availableIds.join(","), touched]);

  const { data: tree, isLoading: treeLoading } = useOKRTree(periods, archived);

  if (isLoading) {
    return <div className="p-8 text-center text-muted-foreground">Carregando...</div>;
  }

  if (!cycle) {
    return (
      <div className="space-y-4">
        <Link to="/cycles"><Button variant="ghost" size="sm"><ArrowLeft className="mr-2 h-4 w-4" />Voltar</Button></Link>
        <p className="text-muted-foreground">Ciclo não encontrado.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link to="/cycles"><Button variant="ghost" size="sm"><ArrowLeft className="mr-2 h-4 w-4" />Voltar</Button></Link>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{cycle.name}</h1>
            {cycle.locked && <Lock className="h-5 w-5 text-muted-foreground" />}
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span className={statusBadge(cycle.status)}>{statusLabel[cycle.status] || cycle.status}</span>
            {cycle.locked && (
              <span className="text-xs text-muted-foreground">Ciclo travado</span>
            )}
          </div>
        </div>
        <ExportReportDialog cycleId={cycle.id} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="card-elevated">
          <CardHeader><CardTitle className="text-base">Detalhes</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">{cycle.description || "Sem descrição"}</p>
            <div className="flex items-center gap-2 text-muted-foreground">
              <Calendar className="h-4 w-4" />
              {format(new Date(cycle.start_date), "dd MMM yyyy", { locale: ptBR })} — {format(new Date(cycle.end_date), "dd MMM yyyy", { locale: ptBR })}
            </div>
          </CardContent>
        </Card>

        <CycleApprovalCard cycleId={cycle.id} cycleStatus={cycle.status} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="okr-archive-filter" className="text-sm font-medium">Exibir OKRs</label>
        <Select value={archived ? "archived" : "active"} onValueChange={(value) => setSearchParams((previous) => {
          const next = new URLSearchParams(previous);
          if (value === "archived") next.set("okrs", "archived"); else next.delete("okrs");
          return next;
        })}>
          <SelectTrigger id="okr-archive-filter" className="w-full sm:w-[200px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Ativos</SelectItem>
            <SelectItem value="archived">Arquivados</SelectItem>
          </SelectContent>
        </Select>
        {archived && <p className="text-sm text-muted-foreground">Abra um objetivo para consultar seu histórico ou restaurá-lo.</p>}
      </div>

      {/* Org chart tree view */}
      <Card className="card-elevated">
        <CardHeader>
          <CardTitle className="text-base">Árvore de OKRs</CardTitle>
        </CardHeader>
        <CardContent className="min-w-0 overflow-x-hidden">

          {treeLoading ? (
            <p className="text-sm text-muted-foreground">Carregando árvore...</p>
          ) : (
            <OKROrgChart
              tree={tree || []}
              extraFilters={
                <PeriodFilter
                  root={root}
                  quarters={quarters}
                  value={periods}
                  onValueChange={(ids) => { setTouched(true); setPeriods(ids); }}
                />
              }
            />
          )}
        </CardContent>
      </Card>

      <Card className="card-elevated">
        <CardHeader><CardTitle className="text-base">OKRs Vinculados</CardTitle></CardHeader>
        <CardContent>
          <ObjectivesList cycleId={cycle.id} archived={archived} />
        </CardContent>
      </Card>
    </div>
  );
}

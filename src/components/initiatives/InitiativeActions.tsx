import { Pencil, Trash2, MessageSquare, Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Initiative } from "@/hooks/useInitiatives";

interface Props {
  init: Initiative;
  canManage: boolean;
  isAdmin: boolean;
  isOwner: boolean;
  expired: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onComments: () => void;
  onArchive: () => void;
  archived: boolean;
}

export default function InitiativeActions({ canManage, isAdmin, isOwner, expired, onEdit, onDelete, onComments, onArchive, archived }: Props) {
  return (
    <div className="flex gap-1">
      <Button size="icon" variant="ghost" onClick={onComments} title="Comentários">
        <MessageSquare className="h-4 w-4" />
      </Button>
      {(canManage || isOwner) && (
        <Button size="icon" variant="ghost" onClick={onArchive} aria-label={archived ? "Restaurar iniciativa" : "Arquivar iniciativa"} title={archived ? "Restaurar iniciativa" : "Arquivar iniciativa"}>
          {archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
        </Button>
      )}
      {!archived && (canManage || isOwner) && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span>
              <Button size="icon" variant="ghost" disabled={expired} onClick={onEdit}>
                <Pencil className="h-4 w-4" />
              </Button>
            </span>
          </TooltipTrigger>
          {expired && <TooltipContent>Prazo expirado</TooltipContent>}
        </Tooltip>
      )}
      {isAdmin && (
        <Button size="icon" variant="ghost" onClick={onDelete}>
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      )}
    </div>
  );
}

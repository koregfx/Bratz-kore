import { Check, Heart, Plus } from "lucide-react";
import type { DollItem } from "@/types";

export function DollActions({ item, owned, wish, onToggleOwned, onToggleWish }: {
  item: DollItem;
  owned: boolean;
  wish: boolean;
  onToggleOwned: (id: string) => void;
  onToggleWish: (id: string) => void;
}) {
  const collectionLabel = owned ? "Quitar de mi colección" : "Añadir a mi colección";
  const wishLabel = wish ? "Quitar de wishlist" : "Añadir a wishlist";
  return (
    <div className="doll-actions" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="action-owned" aria-pressed={owned}
        title={collectionLabel} aria-label={`${collectionLabel} · ${item.title}`}
        onClick={() => onToggleOwned(item.id)}>
        {owned ? <Check size={16} /> : <Plus size={16} />}
        <span>{owned ? "En colección" : "Colección"}</span>
      </button>
      <button type="button" className="action-wish" aria-pressed={wish}
        title={wishLabel} aria-label={`${wishLabel} · ${item.title}`}
        onClick={() => onToggleWish(item.id)}>
        <Heart size={16} fill={wish ? "currentColor" : "none"} />
        <span>Wishlist</span>
      </button>
    </div>
  );
}

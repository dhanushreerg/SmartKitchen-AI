"use client";

import { ingredientEmoji } from "@/lib/ingredients/emoji";
import { cn, daysUntil, titleCase } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import { Pencil, Trash2 } from "lucide-react";

export interface IngredientCardItem {
  id: number;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
  category: string;
  expiryDate: string | null;
}

type ExpiryStatus = "expired" | "soon" | "fresh";

function expiryStatus(expiryDate: string | null): { status: ExpiryStatus; days: number } | null {
  const days = daysUntil(expiryDate);
  if (days == null) return null;
  if (days < 0) return { status: "expired", days };
  if (days <= 3) return { status: "soon", days };
  return { status: "fresh", days };
}

/** Animated expiry indicator. Items expiring within three days pulse gently. */
export function ExpiryIndicator({ status, days }: { status: ExpiryStatus; days: number }) {
  const reduce = useReducedMotion();
  const label =
    status === "expired" ? "Expired" : status === "soon" ? `Use within ${days} day${days === 1 ? "" : "s"}` : `Fresh · ${days}d left`;
  const tone =
    status === "expired"
      ? "bg-rose-50 text-rose-700 ring-rose-200"
      : status === "soon"
        ? "bg-peach text-spice ring-peach-border"
        : "bg-sage text-sage-ink ring-sage-line";
  const dot = status === "expired" ? "bg-rose-500" : status === "soon" ? "bg-brand-deep" : "bg-[#4f9a62]";
  return (
    <span className={cn("mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", tone)}>
      <motion.span
        className={cn("h-1.5 w-1.5 rounded-full", dot)}
        animate={status === "soon" && !reduce ? { scale: [1, 1.7, 1], opacity: [1, 0.45, 1] } : undefined}
        transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
      />
      {label}
    </span>
  );
}

/** Pantry ingredient card with quantity, category, expiry status and edit / delete actions. */
export function IngredientCard({
  item,
  onEdit,
  onDelete,
}: {
  item: IngredientCardItem;
  onEdit?: (item: IngredientCardItem) => void;
  onDelete?: (item: IngredientCardItem) => void;
}) {
  const expiry = expiryStatus(item.expiryDate);
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.94, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 32 }}
      whileHover={{ y: -2 }}
      className="group flex items-center gap-3 rounded-2xl border border-line bg-ivory p-3.5 shadow-[0_6px_18px_rgba(48,35,29,0.04)] transition-shadow hover:shadow-[0_12px_28px_rgba(244,123,67,0.12)]"
    >
      <div
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-peach-soft text-2xl"
        aria-hidden="true"
      >
        {ingredientEmoji(item.canonicalName)}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-ink">{titleCase(item.name)}</p>
        <p className="text-xs text-muted">
          {item.quantity} {item.unit} · {titleCase(item.category)}
        </p>
        {expiry && <ExpiryIndicator status={expiry.status} days={expiry.days} />}
      </div>
      {(onEdit || onDelete) && (
        <div className="flex shrink-0 gap-1 md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100">
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(item)}
              aria-label={`Edit ${item.name}`}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-2xl text-muted transition hover:bg-peach/50 hover:text-ink"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(item)}
              aria-label={`Remove ${item.name}`}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-2xl text-muted transition hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
}

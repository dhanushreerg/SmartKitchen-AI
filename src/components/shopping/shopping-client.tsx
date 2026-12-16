"use client";

import { EmptyState } from "@/components/shared/empty-state";
import { LoadingAnimation } from "@/components/shared/motion";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import { AnimatedCheckbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ProgressBar } from "@/components/ui/progress";
import { api } from "@/lib/client";
import { cn, titleCase } from "@/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Plus, Sparkles, Trash2, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

interface ShoppingItem {
  id: number;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
  category: string;
  completed: boolean;
}

export function ShoppingClient() {
  const reduce = useReducedMotion();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ items: ShoppingItem[] }>("/api/shopping-list");
      setItems(data.items);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your shopping list.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const done = items.filter((i) => i.completed).length;
  const total = items.length;

  const groups = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const item of items) {
      const key = item.category || "other";
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [items]);

  async function addItem(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    setDraft("");
    try {
      await api("/api/shopping-list", { method: "POST", body: JSON.stringify({ items: [{ name }] }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add that item.");
    }
  }

  async function toggle(item: ShoppingItem) {
    const next = !item.completed;
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, completed: next } : i)));
    try {
      await api("/api/shopping-list", { method: "PATCH", body: JSON.stringify({ id: item.id, completed: next }) });
    } catch {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, completed: !next } : i)));
      setError("Couldn't update that item. Please try again.");
    }
  }

  async function removeItem(item: ShoppingItem) {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    try {
      await api(`/api/shopping-list?id=${item.id}`, { method: "DELETE" });
    } catch {
      setError("Couldn't remove that item. Refreshing…");
      await load();
    }
  }

  async function clearCompleted() {
    setItems((prev) => prev.filter((i) => !i.completed));
    try {
      await api("/api/shopping-list?clearCompleted=true", { method: "DELETE" });
    } catch {
      setError("Couldn't clear completed items. Refreshing…");
      await load();
    }
  }

  const allDone = total > 0 && done === total;

  return (
    <PageLayout size="narrow">
      <PageHeader
        eyebrow="Shopping List"
        title="Missing ingredients"
        description="Gaps from your recipes land here automatically. Anything already in your pantry never gets added."
        actions={
          <Button variant="outline" onClick={() => void clearCompleted()} disabled={done === 0}>
            Clear completed
          </Button>
        }
      />

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <Card>
        <CardContent className="space-y-4 p-5">
          <ProgressBar
            value={total ? done / total : 0}
            label={`${done} of ${total} picked up`}
          />
          <AnimatePresence>
            {allDone && (
              <motion.div
                key="all-done"
                initial={reduce ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-2 rounded-2xl border border-sage-line bg-sage px-4 py-3 text-sm font-semibold text-sage-ink"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" /> Basket complete. Time to cook!
              </motion.div>
            )}
          </AnimatePresence>
          <form onSubmit={addItem} className="flex gap-2">
            <Input
              aria-label="Add an item to the shopping list"
              placeholder="Add an item, e.g. milk"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <Button type="submit">
              <Plus className="h-4 w-4" aria-hidden="true" /> Add
            </Button>
          </form>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingAnimation label="Loading your list…" className="py-10" />
      ) : items.length === 0 ? (
        <EmptyState
          kind="shopping"
          title="Your basket is empty"
          description="Open a recipe and tap “Add missing to shopping list”, or add an item above."
          actions={
            <Link href="/recipes">
              <Button>
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" /> Explore Recipes
              </Button>
            </Link>
          }
        />
      ) : (
        groups.map(([category, list]) => (
          <Card key={category}>
            <CardHeader>
              <CardTitle className="text-base">{titleCase(category)}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <AnimatePresence initial={false}>
                {list.map((item) => (
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 24, transition: { duration: 0.2 } }}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border px-3.5 py-3 transition-colors",
                      item.completed ? "border-sage-line bg-sage/40" : "border-line bg-cream/70",
                    )}
                  >
                    <AnimatedCheckbox
                      checked={item.completed}
                      onChange={() => void toggle(item)}
                      label={`Mark ${item.name} as picked up`}
                    />
                    <div className="relative min-w-0 flex-1">
                      <p
                        className={cn(
                          "text-sm font-semibold transition-colors",
                          item.completed ? "text-muted" : "text-ink",
                        )}
                      >
                        {titleCase(item.name)}
                      </p>
                      {item.completed && (
                        <motion.span
                          aria-hidden="true"
                          initial={reduce ? false : { scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 0.3 }}
                          className="absolute top-1/2 left-0 h-0.5 w-full origin-left bg-brand/70"
                        />
                      )}
                      <p className="text-xs text-muted">
                        {item.quantity} {item.unit}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeItem(item)}
                      aria-label={`Remove ${item.name}`}
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-2xl text-muted transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </CardContent>
          </Card>
        ))
      )}
    </PageLayout>
  );
}

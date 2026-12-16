"use client";

import { ChefPipMascot } from "@/components/mascot/chef-pot-mascot";
import { EmptyState } from "@/components/shared/empty-state";
import { FloatingFood } from "@/components/shared/food-illustrations";
import { IngredientCard, type IngredientCardItem } from "@/components/shared/ingredient-card";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { api } from "@/lib/client";
import { daysUntil, titleCase } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import { Brain, Camera, Plus, Sparkles, UtensilsCrossed, Wand2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

const UNITS = ["count", "g", "kg", "ml", "l", "cup", "tbsp", "tsp", "slice", "clove", "bunch"];

const EMPTY_FORM = {
  name: "",
  quantity: 1,
  unit: "count",
  category: "",
  expiryDate: "",
};

type FormState = typeof EMPTY_FORM;

export function PantryClient() {
  const [items, setItems] = useState<IngredientCardItem[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [quickText, setQuickText] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api<{ items: IngredientCardItem[] }>("/api/ingredients");
      setItems(data.items);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your pantry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const stats = useMemo(() => {
    let soon = 0;
    let expired = 0;
    for (const item of items) {
      const days = daysUntil(item.expiryDate);
      if (days == null) continue;
      if (days < 0) expired += 1;
      else if (days <= 3) soon += 1;
    }
    return { total: items.length, soon, expired };
  }, [items]);

  const groups = useMemo(() => {
    const map = new Map<string, IngredientCardItem[]>();
    for (const item of items) {
      const key = item.category || "other";
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [items]);

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = JSON.stringify({
      name: form.name,
      quantity: Number(form.quantity),
      unit: form.unit,
      category: form.category || undefined,
      expiryDate: form.expiryDate || null,
    });
    try {
      if (editingId) {
        await api(`/api/ingredients/${editingId}`, { method: "PUT", body });
        setNotice(`${titleCase(form.name)} updated`);
      } else {
        await api("/api/ingredients", { method: "POST", body });
        setNotice(`${titleCase(form.name)} added to your pantry`);
      }
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function quickAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const lines = quickText
      .split(/[\n,]+/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    setSaving(true);
    try {
      await api("/api/ingredients", {
        method: "POST",
        body: JSON.stringify({ items: lines.map((name) => ({ name })) }),
      });
      setQuickText("");
      setNotice(`${lines.length} ingredient${lines.length === 1 ? "" : "s"} added`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Quick add failed. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(item: IngredientCardItem) {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    try {
      await api(`/api/ingredients/${item.id}`, { method: "DELETE" });
      setNotice(`${titleCase(item.name)} removed`);
    } catch {
      setError("Couldn't remove that ingredient. Refreshing your pantry…");
      await load();
    }
  }

  async function clearAll() {
    if (items.length === 0) return;
    if (!window.confirm("Remove every ingredient from your pantry?")) return;
    const previous = items;
    setItems([]);
    try {
      await api("/api/ingredients", { method: "DELETE" });
      setNotice("Pantry cleared");
    } catch {
      setItems(previous);
      setError("Couldn't clear the pantry. Please try again.");
    }
  }

  function startEdit(item: IngredientCardItem) {
    setEditingId(item.id);
    setForm({
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      category: item.category,
      expiryDate: item.expiryDate ?? "",
    });
    document.getElementById("pantry-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <PageLayout>
      <PageHeader
        eyebrow="My Pantry"
        title="Your kitchen ingredients"
        description="Type naturally: “2 eggs”, “tomatoes”, or “capsicum” are normalized automatically. Track expiry dates to cook what matters first."
        actions={
          <>
            <Link href="/scanner">
              <Button variant="outline">
                <Camera className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Scan Fridge Photo
              </Button>
            </Link>
            <Link href="/generate">
              <Button variant="warm">
                <Wand2 className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Generate AI Recipe
              </Button>
            </Link>
            <Link href="/intelligence">
              <Button variant="sage">
                <Brain className="h-4 w-4" aria-hidden="true" /> Food Intelligence
              </Button>
            </Link>
            <Link href="/recipes">
              <Button>
                <UtensilsCrossed className="h-4 w-4" aria-hidden="true" /> Find Matching Recipes
              </Button>
            </Link>
          </>
        }
      />

      <AnimatePresence>
        {notice && (
          <motion.div
            key={notice}
            role="status"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center gap-2 rounded-2xl border border-sage-line bg-sage px-4 py-3 text-sm font-semibold text-sage-ink"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" /> {notice}
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="relative overflow-hidden rounded-[2rem] border border-peach-border bg-ivory p-5 shadow-sm sm:p-6">
        <FloatingFood />
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <ChefPipMascot
            size="sm"
            mood="happy"
            message={
              items.length === 0
                ? "Add a few ingredients you have on hand, or paste a quick list below. Then find matching recipes!"
                : `You have ${items.length} ingredient${items.length === 1 ? "" : "s"} ready. Add more or jump straight to recipes!`
            }
          />
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-cream px-3 py-1.5 text-xs font-bold text-ink-soft ring-1 ring-line">
              {stats.total} in pantry
            </span>
            <span className="rounded-full bg-peach px-3 py-1.5 text-xs font-bold text-spice">
              {stats.soon} use soon
            </span>
            <span className="rounded-full bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200">
              {stats.expired} expired
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-4">
          <Card id="pantry-form" className="scroll-mt-28">
            <CardHeader>
              <CardTitle>{editingId ? "Edit ingredient" : "Add an ingredient"}</CardTitle>
            </CardHeader>
            <CardContent>
              <form className="space-y-3" onSubmit={submit}>
                <div>
                  <Label htmlFor="name">Ingredient name</Label>
                  <Input
                    id="name"
                    placeholder="e.g. 2 eggs or tomatoes"
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="qty">Quantity</Label>
                    <Input
                      id="qty"
                      type="number"
                      min={0.1}
                      step="any"
                      value={form.quantity}
                      onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))}
                    />
                  </div>
                  <div>
                    <Label htmlFor="unit">Unit</Label>
                    <Select id="unit" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}>
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="category">Category</Label>
                    <Input
                      id="category"
                      placeholder="auto"
                      value={form.category}
                      onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    />
                  </div>
                  <div>
                    <Label htmlFor="expiry">Expiry (optional)</Label>
                    <Input
                      id="expiry"
                      type="date"
                      value={form.expiryDate}
                      onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <Button type="submit" disabled={saving}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {saving ? "Saving…" : editingId ? "Update ingredient" : "Add ingredient"}
                  </Button>
                  {editingId && (
                    <Button type="button" variant="ghost" onClick={resetForm}>
                      Cancel
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick paste</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={quickAdd} className="space-y-3">
                <Textarea
                  aria-label="Paste several ingredients, one per line"
                  placeholder={"2 eggs\n1 tomato\n200 g cheese\nbread"}
                  value={quickText}
                  onChange={(e) => setQuickText(e.target.value)}
                />
                <Button type="submit" variant="sage" disabled={saving}>
                  Parse &amp; add all
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Current pantry ({items.length})</CardTitle>
            <Button size="sm" variant="outline" onClick={() => void clearAll()} disabled={items.length === 0}>
              Clear all
            </Button>
          </CardHeader>
          <CardContent className="space-y-6">
            {loading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="skeleton h-16 rounded-2xl" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                kind="pantry"
                title="Your pantry is empty"
                description="Add what's in your kitchen, paste a shopping list, or snap a fridge photo. Chef Pip will organize everything."
                actions={
                  <>
                    <Link href="/scanner">
                      <Button>
                        <Camera className="h-4 w-4" aria-hidden="true" /> Scan my fridge
                      </Button>
                    </Link>
                    <Button variant="outline" onClick={() => document.getElementById("name")?.focus()}>
                      <Plus className="h-4 w-4" aria-hidden="true" /> Add manually
                    </Button>
                  </>
                }
              />
            ) : (
              groups.map(([category, list]) => (
                <section key={category} aria-label={`${titleCase(category)} ingredients`}>
                  <p className="mb-2.5 text-xs font-bold tracking-wider text-muted-soft uppercase">
                    {titleCase(category)}
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <AnimatePresence initial={false}>
                      {list.map((item) => (
                        <IngredientCard key={item.id} item={item} onEdit={startEdit} onDelete={removeItem} />
                      ))}
                    </AnimatePresence>
                  </div>
                </section>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </PageLayout>
  );
}

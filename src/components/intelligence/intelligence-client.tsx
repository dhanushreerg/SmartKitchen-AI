"use client";

import { ChefPipMascot } from "@/components/mascot/chef-pot-mascot";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingAnimation } from "@/components/shared/motion";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { api } from "@/lib/client";
import type {
  CounterfactualScenario,
  ItemIntelligence,
  KitchenIntelligenceReport,
} from "@/lib/intelligence/engine";
import { ingredientEmoji } from "@/lib/ingredients/emoji";
import { titleCase } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowLeftRight,
  Brain,
  CheckCircle2,
  Coins,
  Leaf,
  Plus,
  Refrigerator,
  ShieldAlert,
  Sparkles,
  ThumbsUp,
  TrendingDown,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

function riskBadgeVariant(level: ItemIntelligence["riskLevel"]) {
  if (level === "expired" || level === "critical") return "danger" as const;
  if (level === "high" || level === "moderate") return "warning" as const;
  return "success" as const;
}

export function IntelligenceClient() {
  const [report, setReport] = useState<KitchenIntelligenceReport | null>(null);
  const [windowDays, setWindowDays] = useState<7 | 14 | 30>(7);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Counterfactual selection state
  const [scenarioAId, setScenarioAId] = useState<string>("");
  const [scenarioBId, setScenarioBId] = useState<string>("");
  const [simResult, setSimResult] = useState<{
    scenarioA: CounterfactualScenario | null;
    scenarioB: CounterfactualScenario | null;
    comparison: {
      winnerId: string;
      scoreGap: number;
      wasteRiskDifference: number;
      financialDifferenceInr: number;
      summary: string;
    } | null;
  } | null>(null);
  const [simulating, setSimulating] = useState(false);

  // Quick inventory transaction form
  const [txMode, setTxMode] = useState<"none" | "purchase" | "consume" | "waste">("none");
  const [txName, setTxName] = useState("");
  const [txQty, setTxQty] = useState("1");
  const [txUnit, setTxUnit] = useState("count");
  const [txCost, setTxCost] = useState("");
  const [txExpiry, setTxExpiry] = useState("");
  const [txBusy, setTxBusy] = useState(false);

  const loadReport = useCallback(async (win: 7 | 14 | 30) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ report: KitchenIntelligenceReport }>(
        `/api/intelligence/report?window=${win}`,
      );
      setReport(res.report);
      const scenarios = res.report.scenarios;
      const defaultA = scenarios[0]?.id ?? "";
      const defaultB =
        scenarios.find((s) => s.id !== defaultA && s.actionType === "buy_item")?.id ??
        scenarios[1]?.id ??
        "";
      setScenarioAId(defaultA);
      setScenarioBId(defaultB);

      if (defaultA && defaultB) {
        const sim = await api<typeof simResult>("/api/intelligence/simulate", {
          method: "POST",
          body: JSON.stringify({ scenarioAId: defaultA, scenarioBId: defaultB, windowDays: win }),
        });
        setSimResult(sim);
      } else {
        setSimResult(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load Kitchen Intelligence Report");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport(windowDays);
  }, [windowDays, loadReport]);

  async function runComparison(aId: string, bId: string) {
    setScenarioAId(aId);
    setScenarioBId(bId);
    setSimulating(true);
    try {
      const sim = await api<typeof simResult>("/api/intelligence/simulate", {
        method: "POST",
        body: JSON.stringify({ scenarioAId: aId, scenarioBId: bId, windowDays }),
      });
      setSimResult(sim);
    } finally {
      setSimulating(false);
    }
  }

  async function sendFeedback(
    rec: KitchenIntelligenceReport["recommendedActions"][number],
    feedback: "followed" | "chose_other" | "purchased_anyway" | "no_longer_have",
  ) {
    const scenario = report?.scenarios.find((s) => s.id === rec.id);
    try {
      const res = await api<{ message: string }>("/api/intelligence/feedback", {
        method: "POST",
        body: JSON.stringify({
          actionId: rec.id,
          actionType: rec.actionType,
          recommendationTitle: rec.title,
          feedback,
          affectedIngredients: rec.affectedIngredients,
          ingredientsToConsume:
            feedback === "followed"
              ? scenario?.ingredientsConsumed.map((i) => ({
                  canonicalName: i.canonicalName,
                  quantity: i.quantity,
                  unit: i.unit,
                }))
              : undefined,
        }),
      });
      setToast(res.message);
      await loadReport(windowDays);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save feedback");
    }
  }

  async function submitTransaction(e: React.FormEvent) {
    e.preventDefault();
    if (!txName.trim()) return;
    setTxBusy(true);
    setError(null);
    try {
      const qty = Math.max(0.1, Number(txQty) || 1);
      if (txMode === "purchase") {
        await api("/api/inventory/purchase", {
          method: "POST",
          body: JSON.stringify({
            name: txName,
            quantity: qty,
            unit: txUnit,
            totalCost: txCost ? Number(txCost) : null,
            expiryDate: txExpiry || null,
          }),
        });
        setToast(`Recorded purchase of ${qty} ${txUnit} ${txName}. Predictions updated!`);
      } else if (txMode === "consume") {
        await api("/api/inventory/consume", {
          method: "POST",
          body: JSON.stringify({ items: [{ name: txName, quantity: qty, unit: txUnit }] }),
        });
        setToast(`Recorded consumption of ${qty} ${txUnit} ${txName}. Forecast updated!`);
      } else if (txMode === "waste") {
        await api("/api/inventory/waste", {
          method: "POST",
          body: JSON.stringify({ name: txName, quantity: qty, unit: txUnit }),
        });
        setToast(`Recorded ${txName} as spoiled/discarded.`);
      }
      setTxName("");
      setTxCost("");
      setTxExpiry("");
      setTxMode("none");
      await loadReport(windowDays);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaction failed");
    } finally {
      setTxBusy(false);
    }
  }

  return (
    <PageLayout>
      <PageHeader
        eyebrow="Predictive Food Intelligence"
        title="Your kitchen, one step ahead."
        description="Simulates the 7-to-30-day consequences of cooking, buying, or waiting — predicting spoilage risk, overstocking, and avoidable waste from your real inventory."
        actions={
          <>
            <Button variant="warm" onClick={() => setTxMode(txMode === "purchase" ? "none" : "purchase")}>
              <Plus className="h-4 w-4 text-brand-deep" /> Record Purchase
            </Button>
            <Button variant="outline" onClick={() => setTxMode(txMode === "consume" ? "none" : "consume")}>
              <TrendingDown className="h-4 w-4 text-brand-deep" /> Log Usage
            </Button>
            <Button variant="outline" onClick={() => setTxMode(txMode === "waste" ? "none" : "waste")}>
              <Trash2 className="h-4 w-4 text-rose-600" /> Mark Spoiled
            </Button>
          </>
        }
      />

      {toast && (
        <div className="flex items-center gap-2 rounded-2xl border border-sage-line bg-sage px-4 py-3 text-sm font-semibold text-sage-ink">
          <CheckCircle2 className="h-4 w-4" /> {toast}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Quick Inventory Transaction Drawer */}
      {txMode !== "none" && (
        <Card className="border-peach-border bg-peach-soft/60">
          <CardHeader>
            <CardTitle className="text-base capitalize">
              {txMode === "purchase"
                ? "Record Grocery Purchase (with actual price & expiry)"
                : txMode === "consume"
                  ? "Record Ingredient Consumption"
                  : "Record Spoiled / Discarded Food"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitTransaction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="lg:col-span-2">
                <Label>Ingredient</Label>
                <Input
                  placeholder="e.g. spinach, milk, tomato"
                  value={txName}
                  onChange={(e) => setTxName(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label>Quantity</Label>
                <Input type="number" step="any" min={0.1} value={txQty} onChange={(e) => setTxQty(e.target.value)} />
              </div>
              <div>
                <Label>Unit</Label>
                <select
                  value={txUnit}
                  onChange={(e) => setTxUnit(e.target.value)}
                  className="flex h-10 w-full rounded-2xl border border-line-strong bg-ivory px-3 text-sm text-ink"
                >
                  {["count", "g", "kg", "ml", "l", "cup", "slice", "pack"].map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              {txMode === "purchase" && (
                <>
                  <div>
                    <Label>Price (₹, optional)</Label>
                    <Input
                      type="number"
                      min={0}
                      placeholder="e.g. 35"
                      value={txCost}
                      onChange={(e) => setTxCost(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label>Expiry Date</Label>
                    <Input type="date" value={txExpiry} onChange={(e) => setTxExpiry(e.target.value)} />
                  </div>
                </>
              )}
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6">
                <Button type="submit" disabled={txBusy}>
                  {txBusy ? "Updating…" : "Save & Recalculate Forecast"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setTxMode("none")}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <LoadingAnimation label="Running spoilage risk & counterfactual simulations…" className="py-16" />
      ) : !report || report.totalItems === 0 ? (
        <EmptyState
          kind="pantry"
          title="Add inventory to activate Predictive Food Intelligence"
          description="Once you log your fridge & pantry items (with optional expiry dates and purchase prices), Chef Pip simulates cooking vs buying decisions."
          illustration={
            <ChefPipMascot
              size="md"
              mood="wave"
              interactive={false}
              message="Add items in Pantry or click Record Purchase above to see live forecasts!"
            />
          }
          actions={
            <Link href="/pantry">
              <Button>
                <Refrigerator className="h-4 w-4" /> Open Kitchen Inventory
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* KITCHEN INTELLIGENCE REPORT KPI STRIP */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border-sage-line bg-sage/35">
              <CardContent className="p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-sage-ink">
                  Inventory Health Score
                </p>
                <p className="mt-2 text-3xl font-extrabold text-ink">
                  {report.inventoryHealthScore}
                  <span className="text-base font-normal text-muted">/100</span>
                </p>
                <p className="mt-1 text-xs text-muted">
                  {report.totalItems} items tracked · {report.itemsAtRiskCount} needing attention
                </p>
              </CardContent>
            </Card>

            <Card className="border-peach-border bg-peach-soft/75">
              <CardContent className="p-5">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-spice">
                  <Coins className="h-3.5 w-3.5" /> Predicted Waste at Risk ({windowDays}d)
                </p>
                <p className="mt-2 text-3xl font-extrabold text-ink">
                  ₹{report.metrics.predictedWasteValueInr}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  {report.metrics.hasActualPrices ? "Uses entered prices" : "Estimated assumption"}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-deep">
                  <Leaf className="h-3.5 w-3.5" /> Potentially Avoidable Waste
                </p>
                <p className="mt-2 text-3xl font-extrabold text-ink">
                  ₹{report.metrics.potentiallyAvoidableWasteInr}
                </p>
                <p className="mt-1 text-[11px] text-muted">By following top recommended action</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">
                  Actual Measured Waste
                </p>
                <p className="mt-2 text-3xl font-extrabold text-ink">
                  ₹{report.metrics.actualMeasuredWasteInr}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  {report.metrics.hasConsumptionHistory
                    ? "Using recorded history"
                    : "Initial estimate baseline (no usage logged yet)"}
                </p>
              </CardContent>
            </Card>
          </div>

          <p className="rounded-2xl border border-line bg-ivory px-4 py-2.5 text-xs text-muted">
            <strong className="text-ink">Financial &amp; Data Transparency:</strong>{" "}
            {report.metrics.priceSourceLabel} Predicted waste, potentially avoidable waste, and
            actual measured waste are tracked separately and never conflated.
          </p>

          {/* COUNTERFACTUAL DECISION ENGINE — "WHAT IF YOU MADE A DIFFERENT CHOICE?" */}
          <Card className="border-peach-border bg-gradient-to-br from-ivory via-cream to-peach-soft/40">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Badge variant="warning" className="mb-1.5">
                    <Brain className="mr-1 h-3 w-3" /> Counterfactual Decision Engine
                  </Badge>
                  <CardTitle className="text-xl">What if you made a different choice?</CardTitle>
                </div>
                <ArrowLeftRight className="h-5 w-5 text-brand-deep" />
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {report.scenarios.length < 2 ? (
                <p className="text-sm text-muted">
                  Add at least two inventory items to compare counterfactual cooking &amp; buying scenarios.
                </p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="scen-a">Scenario A</Label>
                      <select
                        id="scen-a"
                        value={scenarioAId}
                        onChange={(e) => void runComparison(e.target.value, scenarioBId)}
                        className="flex h-10 w-full rounded-2xl border border-line-strong bg-ivory px-3 text-sm font-semibold text-ink"
                      >
                        {report.scenarios.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title} (Score {s.score})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <Label htmlFor="scen-b">Scenario B</Label>
                      <select
                        id="scen-b"
                        value={scenarioBId}
                        onChange={(e) => void runComparison(scenarioAId, e.target.value)}
                        className="flex h-10 w-full rounded-2xl border border-line-strong bg-ivory px-3 text-sm font-semibold text-ink"
                      >
                        {report.scenarios.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title} (Score {s.score})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {simResult?.comparison && (
                    <div className="rounded-2xl border border-sage-line bg-sage/60 px-4 py-3 text-sm font-bold text-sage-ink">
                      <Sparkles className="mr-1.5 inline h-4 w-4" />
                      {simulating ? "Recalculating forecast…" : simResult.comparison.summary}
                    </div>
                  )}

                  <div className="grid gap-4 md:grid-cols-2">
                    {[
                      { label: "Scenario A", data: simResult?.scenarioA },
                      { label: "Scenario B", data: simResult?.scenarioB },
                    ].map(({ label, data }) =>
                      data ? (
                        <div
                          key={label}
                          className={`rounded-3xl border p-5 ${
                            simResult?.comparison?.winnerId === data.id
                              ? "border-brand bg-ivory shadow-md ring-2 ring-brand/20"
                              : "border-line bg-ivory/80"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-deep">
                                {label}
                              </span>
                              <h3 className="mt-0.5 text-base font-extrabold text-ink">{data.title}</h3>
                              <p className="text-xs text-muted">{data.subtitle}</p>
                            </div>
                            <Badge variant={data.score >= 65 ? "success" : "danger"}>
                              Score {data.score}
                            </Badge>
                          </div>

                          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                            <div className="rounded-xl bg-cream p-2.5">
                              <p className="text-muted">Waste Risk</p>
                              <p className="font-extrabold text-ink">
                                {data.wasteRiskBefore} → {data.wasteRiskAfter}{" "}
                                <span
                                  className={
                                    data.wasteRiskDelta <= 0 ? "text-sage-ink" : "text-rose-700"
                                  }
                                >
                                  ({data.wasteRiskDelta > 0 ? `+${data.wasteRiskDelta}` : data.wasteRiskDelta})
                                </span>
                              </p>
                            </div>
                            <div className="rounded-xl bg-cream p-2.5">
                              <p className="text-muted">Money at Risk</p>
                              <p className="font-extrabold text-ink">
                                ₹{data.moneyAtRiskBeforeInr} → ₹{data.moneyAtRiskAfterInr}
                              </p>
                            </div>
                          </div>

                          {data.ingredientsConsumed.length > 0 && (
                            <div className="mt-3">
                              <p className="text-[11px] font-bold uppercase text-muted">
                                Ingredients Utilized
                              </p>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {data.ingredientsConsumed.map((c) => (
                                  <Badge key={c.canonicalName} variant="success">
                                    {titleCase(c.name)} ({c.quantity} {c.unit})
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}

                          <p className="mt-3 text-xs font-medium text-ink-soft">
                            <strong>New purchases required:</strong>{" "}
                            {data.newPurchasesRequired.length === 0
                              ? "None"
                              : data.newPurchasesRequired.map((p) => `${p.name} (${p.quantity} ${p.unit})`).join(", ")}
                          </p>

                          {data.nutritionContribution && (
                            <p className="mt-1.5 text-xs text-muted">
                              Nutrition / serving: {data.nutritionContribution.calories} kcal · P{" "}
                              {data.nutritionContribution.protein}g · C {data.nutritionContribution.carbs}g · F{" "}
                              {data.nutritionContribution.fat}g
                            </p>
                          )}

                          <ul className="mt-3 space-y-1 border-t border-line-soft pt-3 text-xs text-muted">
                            {data.whyReasons.map((reason) => (
                              <li key={reason}>• {reason}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null,
                    )}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* RECOMMENDED ACTIONS + LEARNING FEEDBACK LOOP */}
          <Card>
            <CardHeader>
              <CardTitle>Recommended Kitchen Decisions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {report.recommendedActions.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-2xl border border-line bg-cream/70 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            rec.priority === "urgent"
                              ? "danger"
                              : rec.priority === "high"
                                ? "warning"
                                : "success"
                          }
                        >
                          {rec.priority}
                        </Badge>
                        <h3 className="font-extrabold text-ink">{rec.title}</h3>
                      </div>
                      <p className="mt-1 text-sm text-ink-soft">{rec.summary}</p>
                    </div>
                    {rec.recipeId && (
                      <Link href={`/recipes/${rec.recipeId}`}>
                        <Button size="sm" variant="outline">
                          Open Recipe →
                        </Button>
                      </Link>
                    )}
                  </div>

                  <ul className="mt-2.5 space-y-1 text-xs text-muted">
                    {rec.why.map((w) => (
                      <li key={w}>✓ {w}</li>
                    ))}
                  </ul>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted">
                      <ThumbsUp className="h-3.5 w-3.5 text-brand-deep" /> Was this recommendation helpful?
                    </span>
                    <Button
                      size="sm"
                      variant="sage"
                      onClick={() => void sendFeedback(rec, "followed")}
                    >
                      Yes, I followed it
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void sendFeedback(rec, "chose_other")}
                    >
                      I chose another meal
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void sendFeedback(rec, "purchased_anyway")}
                    >
                      Purchased anyway
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void sendFeedback(rec, "no_longer_have")}
                    >
                      No longer have item
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* 7 / 14 / 30-DAY FORECAST VISUALIZATION */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>{windowDays}-Day Food Waste &amp; Depletion Forecast</CardTitle>
              <div className="flex gap-1.5">
                {([7, 14, 30] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWindowDays(w)}
                    className={`cursor-pointer rounded-xl px-3 py-1 text-xs font-bold ${
                      windowDays === w
                        ? "bg-brand text-white"
                        : "bg-cream text-muted ring-1 ring-line"
                    }`}
                  >
                    {w} Days
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="overflow-x-auto">
                <div className="flex min-w-[540px] items-end gap-2 pt-4" style={{ height: 180 }}>
                  {report.forecast.slice(0, 14).map((day) => {
                    const maxRisk = Math.max(
                      10,
                      ...report.forecast.map((d) => d.estimatedWasteRiskInr),
                    );
                    const barHeight = Math.max(
                      12,
                      Math.round((day.estimatedWasteRiskInr / maxRisk) * 115),
                    );
                    const hasRisk = day.atRiskItemsCount > 0;
                    return (
                      <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                        <span className="text-[10px] font-bold text-ink">
                          {day.estimatedWasteRiskInr > 0 ? `₹${day.estimatedWasteRiskInr}` : "₹0"}
                        </span>
                        <div
                          title={`${day.label}: ${day.expiringItems.join(", ") || "No items expiring"}`}
                          className={`w-full max-w-[34px] rounded-t-xl transition-all ${
                            hasRisk ? "bg-brand" : "bg-sage"
                          }`}
                          style={{ height: `${barHeight}px` }}
                        />
                        <span className="truncate text-[10px] font-semibold text-muted">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {report.forecast.slice(0, 7).map((d) => (
                  <div key={d.date} className="rounded-xl border border-line bg-cream px-3 py-2 text-xs">
                    <div className="flex justify-between font-bold text-ink">
                      <span>{d.label}</span>
                      <span>{d.remainingItemsCount} stocked</span>
                    </div>
                    <p className="mt-0.5 text-muted">
                      {d.expiringItems.length > 0
                        ? `Near expiry: ${d.expiringItems.join(", ")}`
                        : d.suggestedMeal
                          ? `Suggested: ${d.suggestedMeal}`
                          : "Steady inventory"}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* SPOILAGE RISK & OVERSTOCKED INVENTORY TABLE */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Inventory Spoilage Risk &amp; Consumption Forecast</CardTitle>
              <Link href="/pantry" className="text-xs font-bold text-brand-deep">
                Edit Inventory →
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {report.allItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-cream/60 p-3.5 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{ingredientEmoji(item.canonicalName)}</span>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-ink">{titleCase(item.name)}</span>
                        <Badge variant={riskBadgeVariant(item.riskLevel)}>
                          {item.riskLevel}
                        </Badge>
                        {item.overstocked && <Badge variant="warning">Overstocked</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {item.quantity} {item.unit} ({item.storageType}) ·{" "}
                        {item.daysRemaining != null
                          ? item.daysRemaining < 0
                            ? "Expired"
                            : `${item.daysRemaining}d left${item.expiryIsEstimated ? " (est.)" : ""}`
                          : "Shelf-stable"}{" "}
                        · ~{item.dailyConsumptionRate} {item.unit}/day (
                        {item.consumptionSource.replace(/_/g, " ")})
                      </p>
                      {item.safetyNote && (
                        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-rose-700">
                          <AlertTriangle className="h-3.5 w-3.5" /> {item.safetyNote}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="text-right text-xs">
                    {item.estimatedValueAtRiskInr != null && item.estimatedValueAtRiskInr > 0 ? (
                      <p className="font-bold text-spice">
                        At risk: ₹{item.estimatedValueAtRiskInr}
                      </p>
                    ) : (
                      <p className="font-semibold text-sage-ink">Low waste risk</p>
                    )}
                    <p className="text-[11px] text-muted">
                      Supply: {item.estimatedDaysOfSupply != null ? `~${item.estimatedDaysOfSupply}d` : "—"}
                    </p>
                  </div>
                </div>
              ))}

              <div className="flex items-start gap-2 rounded-2xl border border-line bg-ivory p-3.5 text-xs text-muted">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-brand-deep" />
                <p>{report.foodSafetyNotice}</p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </PageLayout>
  );
}

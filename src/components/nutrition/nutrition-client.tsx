"use client";

import { ChefPipMascot } from "@/components/mascot/chef-pot-mascot";
import { ChefPipOnboarding } from "@/components/onboarding/chef-pip-onboarding";
import { LoadingAnimation } from "@/components/shared/motion";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { api } from "@/lib/client";
import {
  ACTIVITY_MULTIPLIERS,
  FITNESS_GOALS,
  MEDICAL_DISCLAIMER,
  calculateNutritionBlueprint,
} from "@/lib/nutrition/calculator";
import type { ActivityLevel, FitnessGoal, MetabolicSex, NutritionBlueprint } from "@/types";
import {
  CalendarDays,
  CheckCircle2,
  Droplets,
  Flame,
  Info,
  Save,
  ShieldAlert,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export function NutritionClient() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);

  const [age, setAge] = useState(28);
  const [sex, setSex] = useState<MetabolicSex>("other");
  const [heightCm, setHeightCm] = useState(170);
  const [weightKg, setWeightKg] = useState(68);
  const [targetWeightKg, setTargetWeightKg] = useState("");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>("moderately_active");
  const [weeklyActivityDays, setWeeklyActivityDays] = useState(3);
  const [fitnessGoal, setFitnessGoal] = useState<FitnessGoal>("maintain_weight");

  const [dietContext, setDietContext] = useState<{
    dietTypes: string[];
    specialized: string[];
    nutritionGoals: string[];
    healthConditions: string[];
    clinicianRestrictions: string | null;
  }>({
    dietTypes: ["none"],
    specialized: [],
    nutritionGoals: [],
    healthConditions: [],
    clinicianRestrictions: null,
  });

  const [serverBlueprint, setServerBlueprint] = useState<NutritionBlueprint | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [npRes, prefRes] = await Promise.all([
        api<{
          profile: {
            age: number;
            sex: MetabolicSex;
            heightCm: number;
            weightKg: number;
            targetWeightKg: number | null;
            activityLevel: ActivityLevel;
            weeklyActivityDays: number | null;
            fitnessGoal: FitnessGoal;
          } | null;
          blueprint: NutritionBlueprint | null;
        }>("/api/nutrition/profile"),
        api<{
          preferences: {
            dietPreferences?: { dietaryTypes?: string[]; specialized?: string[]; nutritionGoals?: string[] };
            healthConditions?: string[];
            clinicianRestrictions?: string | null;
          };
        }>("/api/preferences"),
      ]);

      if (npRes.profile) {
        setAge(npRes.profile.age);
        setSex(npRes.profile.sex);
        setHeightCm(npRes.profile.heightCm);
        setWeightKg(npRes.profile.weightKg);
        setTargetWeightKg(npRes.profile.targetWeightKg ? String(npRes.profile.targetWeightKg) : "");
        setActivityLevel(npRes.profile.activityLevel);
        setWeeklyActivityDays(npRes.profile.weeklyActivityDays ?? 3);
        setFitnessGoal(npRes.profile.fitnessGoal);
      }
      if (npRes.blueprint) setServerBlueprint(npRes.blueprint);
      setDietContext({
        dietTypes: prefRes.preferences?.dietPreferences?.dietaryTypes ?? ["none"],
        specialized: prefRes.preferences?.dietPreferences?.specialized ?? [],
        nutritionGoals: prefRes.preferences?.dietPreferences?.nutritionGoals ?? [],
        healthConditions: prefRes.preferences?.healthConditions ?? [],
        clinicianRestrictions: prefRes.preferences?.clinicianRestrictions ?? null,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const liveBlueprint = calculateNutritionBlueprint({
    age,
    sex,
    heightCm,
    weightKg,
    targetWeightKg: targetWeightKg ? Number(targetWeightKg) : null,
    activityLevel,
    weeklyActivityDays,
    fitnessGoal,
    ...dietContext,
  });

  async function saveBlueprint(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedToast(null);
    try {
      const res = await api<{ blueprint: NutritionBlueprint }>("/api/nutrition/calculate", {
        method: "POST",
        body: JSON.stringify({
          age,
          sex,
          heightCm,
          weightKg,
          targetWeightKg: targetWeightKg ? Number(targetWeightKg) : null,
          activityLevel,
          weeklyActivityDays,
          fitnessGoal,
          save: true,
        }),
      });
      setServerBlueprint(res.blueprint);
      setSavedToast("Daily Nutrition Blueprint saved to PostgreSQL!");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <PageLayout>
        <LoadingAnimation label="Calculating your nutrition blueprint…" className="py-16" />
      </PageLayout>
    );
  }

  const bp = liveBlueprint;
  const pctP = bp.macroPercentages.protein;
  const pctC = bp.macroPercentages.carbs;
  const pctF = bp.macroPercentages.fat;

  // SVG donut geometry (circumference = 2 * pi * 54 ≈ 339.3)
  const C = 339.29;
  const segP = (pctP / 100) * C;
  const segC = (pctC / 100) * C;
  const segF = (pctF / 100) * C;

  return (
    <PageLayout>
      <PageHeader
        eyebrow="My Nutrition Blueprint"
        title="Personalized Daily Nutrition Engine"
        description="Evidence-informed BMR (Mifflin-St Jeor), TDEE, and macronutrient targets calculated dynamically from your profile, goals, and health considerations."
        actions={
          <>
            <Button variant="warm" onClick={() => setWizardOpen(true)}>
              <Sparkles className="h-4 w-4 text-brand-deep" /> Chef Pip Onboarding
            </Button>
            <Link href="/meal-plan">
              <Button>
                <CalendarDays className="h-4 w-4" /> Plan My Week
              </Button>
            </Link>
          </>
        }
      />

      {savedToast && (
        <div className="flex items-center gap-2 rounded-2xl border border-sage-line bg-sage px-4 py-3 text-sm font-semibold text-sage-ink">
          <CheckCircle2 className="h-4 w-4" /> {savedToast}
        </div>
      )}

      {/* Visual Macro Dashboard */}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="border-peach-border bg-gradient-to-br from-peach-soft via-ivory to-sage/30">
          <CardContent className="p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant="warning">Your Daily Nutrition Blueprint</Badge>
              <span className="text-xs font-semibold text-muted">
                {serverBlueprint ? "Saved in profile" : "Live preview — click Save to persist"}
              </span>
            </div>

            <div className="mt-6 grid items-center gap-6 sm:grid-cols-[auto_1fr]">
              {/* Circular SVG Macro Ring */}
              <div className="relative mx-auto flex h-40 w-40 items-center justify-center">
                <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                  <circle cx="70" cy="70" r="54" fill="none" stroke="#EFE3D5" strokeWidth="14" />
                  <circle
                    cx="70"
                    cy="70"
                    r="54"
                    fill="none"
                    stroke="#F47B43"
                    strokeWidth="14"
                    strokeDasharray={`${segP} ${C}`}
                    strokeDashoffset={0}
                  />
                  <circle
                    cx="70"
                    cy="70"
                    r="54"
                    fill="none"
                    stroke="#30231D"
                    strokeWidth="14"
                    strokeDasharray={`${segC} ${C}`}
                    strokeDashoffset={-segP}
                  />
                  <circle
                    cx="70"
                    cy="70"
                    r="54"
                    fill="none"
                    stroke="#4F9A62"
                    strokeWidth="14"
                    strokeDasharray={`${segF} ${C}`}
                    strokeDashoffset={-(segP + segC)}
                  />
                </svg>
                <div className="absolute text-center">
                  <Flame className="mx-auto h-4 w-4 text-brand-deep" />
                  <p className="text-2xl font-extrabold text-ink">{bp.dailyCalories.toLocaleString()}</p>
                  <p className="text-[11px] font-semibold text-muted">kcal / day</p>
                </div>
              </div>

              <div className="space-y-3">
                {[
                  { label: "Protein", g: bp.proteinG, kcal: bp.proteinG * 4, pct: pctP, color: "bg-brand" },
                  { label: "Carbohydrates", g: bp.carbsG, kcal: bp.carbsG * 4, pct: pctC, color: "bg-ink" },
                  { label: "Fat", g: bp.fatG, kcal: bp.fatG * 9, pct: pctF, color: "bg-[#4F9A62]" },
                ].map((m) => (
                  <div key={m.label}>
                    <div className="flex items-center justify-between text-xs font-bold text-ink">
                      <span>{m.label}</span>
                      <span>
                        {m.g} g · {m.kcal} kcal ({m.pct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-cream-deep">
                      <div className={`h-full rounded-full ${m.color}`} style={{ width: `${m.pct}%` }} />
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap gap-2 pt-2 text-xs font-bold">
                  <span className="rounded-xl bg-ivory px-3 py-1.5 text-ink ring-1 ring-line">
                    BMR: {bp.bmr} kcal
                  </span>
                  <span className="rounded-xl bg-ivory px-3 py-1.5 text-ink ring-1 ring-line">
                    TDEE: {bp.tdee} kcal
                  </span>
                  <span className="rounded-xl bg-sage px-3 py-1.5 text-sage-ink">
                    Fiber ~{bp.fiberG} g/day
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-xl bg-sage px-3 py-1.5 text-sage-ink">
                    <Droplets className="h-3.5 w-3.5" /> Water ~{bp.waterLiters} L/day
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border border-line bg-ivory p-4 text-sm text-ink-soft">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-deep">
                <Info className="h-3.5 w-3.5" /> Why Chef Pip suggested these targets
              </p>
              <p className="mt-1.5 leading-relaxed text-ink">{bp.rationale}</p>
            </div>

            {bp.safetyWarnings.length > 0 && (
              <div className="mt-4 space-y-2">
                {bp.safetyWarnings.map((w) => (
                  <div
                    key={w}
                    className="flex items-start gap-2 rounded-2xl border border-peach-border bg-peach-soft p-3 text-xs text-spice"
                  >
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Interactive Calculator Form */}
        <Card>
          <CardHeader>
            <CardTitle>Update Your Metabolic Inputs</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveBlueprint} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="n-age">Age (years)</Label>
                  <Input
                    id="n-age"
                    type="number"
                    min={14}
                    max={100}
                    value={age}
                    onChange={(e) => setAge(Number(e.target.value) || 25)}
                  />
                </div>
                <div>
                  <Label htmlFor="n-sex">Metabolic Calculation Sex</Label>
                  <select
                    id="n-sex"
                    value={sex}
                    onChange={(e) => setSex(e.target.value as MetabolicSex)}
                    className="flex h-10 w-full rounded-2xl border border-line-strong bg-ivory px-3 text-sm text-ink"
                  >
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Neutral / Other</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="n-h">Height (cm)</Label>
                  <Input
                    id="n-h"
                    type="number"
                    min={120}
                    max={230}
                    value={heightCm}
                    onChange={(e) => setHeightCm(Number(e.target.value) || 170)}
                  />
                </div>
                <div>
                  <Label htmlFor="n-w">Weight (kg)</Label>
                  <Input
                    id="n-w"
                    type="number"
                    min={30}
                    max={250}
                    value={weightKg}
                    onChange={(e) => setWeightKg(Number(e.target.value) || 68)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="n-tw">Target Weight (kg, optional)</Label>
                  <Input
                    id="n-tw"
                    type="number"
                    placeholder="Optional"
                    value={targetWeightKg}
                    onChange={(e) => setTargetWeightKg(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="n-days">Active Days / Week</Label>
                  <Input
                    id="n-days"
                    type="number"
                    min={0}
                    max={7}
                    value={weeklyActivityDays}
                    onChange={(e) => setWeeklyActivityDays(Number(e.target.value) || 0)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="n-act">Activity Level</Label>
                <select
                  id="n-act"
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                  className="flex h-10 w-full rounded-2xl border border-line-strong bg-ivory px-3 text-sm text-ink"
                >
                  {(Object.keys(ACTIVITY_MULTIPLIERS) as ActivityLevel[]).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {ACTIVITY_MULTIPLIERS[lvl].label} — {ACTIVITY_MULTIPLIERS[lvl].description}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label htmlFor="n-goal">Primary Fitness Goal</Label>
                <select
                  id="n-goal"
                  value={fitnessGoal}
                  onChange={(e) => setFitnessGoal(e.target.value as FitnessGoal)}
                  className="flex h-10 w-full rounded-2xl border border-line-strong bg-ivory px-3 text-sm text-ink"
                >
                  {FITNESS_GOALS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label} — {g.description}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-2">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save Nutrition Blueprint"}
                </Button>
                <Link href="/recipes">
                  <Button variant="outline">
                    <UtensilsCrossed className="h-4 w-4 text-brand-deep" /> Match Recipes
                  </Button>
                </Link>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Chef Pip & Medical Disclaimer */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <ChefPipMascot
            size="sm"
            mood="happy"
            message="Every recipe recommendation and weekly menu uses your saved Daily Nutrition Blueprint!"
          />
          <p className="max-w-xl text-xs leading-relaxed text-muted">{MEDICAL_DISCLAIMER}</p>
        </CardContent>
      </Card>

      <ChefPipOnboarding
        forceOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onCompleted={() => void load()}
      />
    </PageLayout>
  );
}

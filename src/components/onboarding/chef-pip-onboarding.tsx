"use client";

import { ChefPipMascot, type MascotMood } from "@/components/mascot/chef-pot-mascot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { api } from "@/lib/client";
import {
  COMMON_ALLERGENS,
  HEALTH_CONDITIONS,
  INDIAN_REGIONAL_CUISINES,
  detectPreferenceConflicts,
} from "@/lib/diet/health-rules";
import { DIET_TYPES, NUTRITION_GOALS, SPECIALIZED_DIETS } from "@/lib/diet/rules";
import {
  ACTIVITY_MULTIPLIERS,
  FITNESS_GOALS,
  MEDICAL_DISCLAIMER,
  calculateNutritionBlueprint,
} from "@/lib/nutrition/calculator";
import type { ActivityLevel, FitnessGoal, MetabolicSex } from "@/types";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChefHat,
  Flame,
  Heart,
  ShieldAlert,
  Sparkles,
  Utensils,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

const DISMISS_SESSION_KEY = "smartkitchen_onboarding_later";

const DIET_EMOJI: Record<string, string> = {
  none: "🍽️",
  vegetarian: "🥗",
  vegan: "🌱",
  eggetarian: "🥚",
  pescatarian: "🐟",
  jain: "🪷",
  non_vegetarian: "🍗",
};

const GOAL_EMOJI: Record<string, string> = {
  high_protein: "💪",
  muscle_building: "🏋️",
  weight_loss: "⚖️",
  low_calorie: "🪶",
  low_carb: "🥦",
  low_fat: "🌿",
  low_sugar: "🫐",
};

const SPECIAL_EMOJI: Record<string, string> = {
  keto: "🥑",
  mediterranean: "🫒",
  gluten_free: "🌾",
  dairy_free: "🥥",
};

const EQUIPMENT_OPTIONS = [
  "stove",
  "pressure cooker",
  "oven",
  "microwave",
  "air fryer",
  "blender",
];

const COOKING_TIME_OPTIONS = [
  { label: "Under 15 min", minutes: 15 },
  { label: "15–30 min", minutes: 30 },
  { label: "30–45 min", minutes: 45 },
  { label: "45–60 min", minutes: 60 },
  { label: "No time limit", minutes: 120 },
];

const MEAL_TYPE_OPTIONS = [
  { id: "any", label: "All Meals" },
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
  { id: "snack", label: "Snacks" },
];

interface OnboardingWizardProps {
  /** auto: show welcome popup automatically on homepage if onboarding is incomplete */
  autoPrompt?: boolean;
  /** controlled open state for Profile / Dashboard "Personalize My Kitchen" button */
  forceOpen?: boolean;
  onClose?: () => void;
  onCompleted?: () => void;
}

export function ChefPipOnboarding({
  autoPrompt = false,
  forceOpen = false,
  onClose,
  onCompleted,
}: OnboardingWizardProps) {
  const router = useRouter();
  const reduce = useReducedMotion();

  const [phase, setPhase] = useState<"closed" | "welcome" | "wizard">("closed");
  const [step, setStep] = useState(1); // 1..8
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedPlanId, setGeneratedPlanId] = useState<number | null>(null);

  // Step 1: Primary Diet
  const [primaryDiet, setPrimaryDiet] = useState<string>("none");
  // Step 2: Nutrition Goals
  const [nutritionGoals, setNutritionGoals] = useState<string[]>([]);
  // Step 3: Specialized Diets
  const [specialized, setSpecialized] = useState<string[]>([]);
  // Step 4: Health & Allergies
  const [healthConditions, setHealthConditions] = useState<string[]>([]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [customAllergy, setCustomAllergy] = useState("");
  const [intoleranceText, setIntoleranceText] = useState("");
  const [healthNotes, setHealthNotes] = useState("");
  const [clinicianRestrictions, setClinicianRestrictions] = useState("");
  // Step 5: Personal Nutrition Profile
  const [age, setAge] = useState(28);
  const [sex, setSex] = useState<MetabolicSex>("other");
  const [heightCm, setHeightCm] = useState(170);
  const [weightKg, setWeightKg] = useState(68);
  const [targetWeightKg, setTargetWeightKg] = useState<string>("");
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>("moderately_active");
  const [weeklyActivityDays, setWeeklyActivityDays] = useState(3);
  const [fitnessGoal, setFitnessGoal] = useState<FitnessGoal>("maintain_weight");
  // Step 6: Kitchen Preferences
  const [householdSize, setHouseholdSize] = useState(2);
  const [cuisines, setCuisines] = useState<string[]>(["south_indian", "north_indian"]);
  const [spiceLevel, setSpiceLevel] = useState(2);
  const [maxCookingTime, setMaxCookingTime] = useState(30);
  const [preferredMeal, setPreferredMeal] = useState("any");
  const [equipment, setEquipment] = useState<string[]>(["stove", "pressure cooker", "blender"]);
  const [dailyBudgetInr, setDailyBudgetInr] = useState<string>("");
  const [mealsPerDay, setMealsPerDay] = useState(4);
  // Step 7: Weekly Plan Choice
  const [wantWeeklyPlan, setWantWeeklyPlan] = useState(true);

  // Hydrate existing saved preferences from PostgreSQL
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await api<{
          preferences: {
            diet?: string;
            dietPreferences?: {
              dietaryTypes?: string[];
              nutritionGoals?: string[];
              specialized?: string[];
            };
            cuisinePreferences?: string[];
            maxCookingTime?: number;
            preferredMeal?: string;
            allergies?: string[];
            intolerances?: string[];
            equipment?: string[];
            healthConditions?: string[];
            healthNotes?: string | null;
            clinicianRestrictions?: string | null;
            householdSize?: number;
            preferredSpiceLevel?: number;
            dailyBudgetInr?: number | null;
            mealsPerDay?: number;
            weeklyPlanEnabled?: boolean;
            onboardingCompleted?: boolean;
          };
          nutritionProfile?: {
            age: number;
            sex: MetabolicSex;
            heightCm: number;
            weightKg: number;
            targetWeightKg: number | null;
            activityLevel: ActivityLevel;
            weeklyActivityDays: number | null;
            fitnessGoal: FitnessGoal;
          } | null;
        }>("/api/preferences");
        if (cancelled) return;

        const p = res.preferences;
        if (p) {
          const diet = p.dietPreferences?.dietaryTypes?.[0] ?? (p.diet === "no_preference" ? "none" : p.diet ?? "none");
          setPrimaryDiet(diet);
          setNutritionGoals(p.dietPreferences?.nutritionGoals ?? []);
          setSpecialized(p.dietPreferences?.specialized ?? []);
          setHealthConditions(p.healthConditions ?? []);
          setAllergies(p.allergies ?? []);
          setIntoleranceText((p.intolerances ?? []).join(", "));
          setHealthNotes(p.healthNotes ?? "");
          setClinicianRestrictions(p.clinicianRestrictions ?? "");
          if (p.cuisinePreferences?.length) setCuisines(p.cuisinePreferences);
          if (p.maxCookingTime) setMaxCookingTime(p.maxCookingTime);
          if (p.preferredMeal) setPreferredMeal(p.preferredMeal);
          if (p.equipment?.length) setEquipment(p.equipment);
          if (p.householdSize) setHouseholdSize(p.householdSize);
          if (p.preferredSpiceLevel != null) setSpiceLevel(p.preferredSpiceLevel);
          if (p.dailyBudgetInr != null) setDailyBudgetInr(String(p.dailyBudgetInr));
          if (p.mealsPerDay) setMealsPerDay(p.mealsPerDay);
          if (p.weeklyPlanEnabled != null) setWantWeeklyPlan(p.weeklyPlanEnabled);
        }

        if (res.nutritionProfile) {
          const np = res.nutritionProfile;
          setAge(np.age);
          setSex(np.sex);
          setHeightCm(np.heightCm);
          setWeightKg(np.weightKg);
          setTargetWeightKg(np.targetWeightKg ? String(np.targetWeightKg) : "");
          setActivityLevel(np.activityLevel);
          setWeeklyActivityDays(np.weeklyActivityDays ?? 3);
          setFitnessGoal(np.fitnessGoal);
        }

        if (autoPrompt && !p?.onboardingCompleted) {
          const dismissed =
            typeof window !== "undefined" &&
            window.sessionStorage.getItem(DISMISS_SESSION_KEY) === "1";
          if (!dismissed) {
            setTimeout(() => {
              if (!cancelled) setPhase("welcome");
            }, 650);
          }
        }
      } catch {
        // Non-blocking if DB temporarily unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [autoPrompt]);

  useEffect(() => {
    if (forceOpen) {
      setStep(1);
      setPhase("wizard");
    }
  }, [forceOpen]);

  const conflicts = useMemo(
    () =>
      detectPreferenceConflicts({
        primaryDiet,
        specialized,
        nutritionGoals,
        healthConditions,
      }),
    [primaryDiet, specialized, nutritionGoals, healthConditions],
  );

  const blueprint = useMemo(
    () =>
      calculateNutritionBlueprint({
        age,
        sex,
        heightCm,
        weightKg,
        targetWeightKg: targetWeightKg ? Number(targetWeightKg) : null,
        activityLevel,
        weeklyActivityDays,
        fitnessGoal,
        dietTypes: [primaryDiet],
        specializedDiets: specialized,
        nutritionGoals,
        healthConditions,
        clinicianRestrictions,
      }),
    [
      age,
      sex,
      heightCm,
      weightKg,
      targetWeightKg,
      activityLevel,
      weeklyActivityDays,
      fitnessGoal,
      primaryDiet,
      specialized,
      nutritionGoals,
      healthConditions,
      clinicianRestrictions,
    ],
  );

  function toggleMulti(list: string[], id: string, setter: (next: string[]) => void) {
    if (id === "none") {
      setter([]);
      return;
    }
    const clean = list.filter((x) => x !== "none");
    setter(clean.includes(id) ? clean.filter((x) => x !== id) : [...clean, id]);
  }

  function addCustomAllergy() {
    const val = customAllergy.trim();
    if (!val) return;
    if (!allergies.some((a) => a.toLowerCase() === val.toLowerCase())) {
      setAllergies((prev) => [...prev, val]);
    }
    setCustomAllergy("");
  }

  function handleDismiss() {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(DISMISS_SESSION_KEY, "1");
    }
    setPhase("closed");
    onClose?.();
  }

  async function saveAllAndFinish(redirectToPlan = false) {
    setSaving(true);
    setError(null);
    try {
      const intolerances = intoleranceText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      await api("/api/preferences", {
        method: "POST",
        body: JSON.stringify({
          diet: primaryDiet === "none" ? "no_preference" : primaryDiet,
          dietPreferences: {
            dietaryTypes: [primaryDiet],
            nutritionGoals,
            specialized,
            additional: maxCookingTime <= 20 ? ["quick_meals"] : [],
          },
          healthConditions: healthConditions.filter((h) => h !== "none"),
          allergies,
          intolerances,
          healthNotes: healthNotes.trim() || null,
          clinicianRestrictions: clinicianRestrictions.trim() || null,
          cuisinePreferences: cuisines,
          maxCookingTime,
          preferredMeal,
          equipment,
          householdSize,
          preferredSpiceLevel: spiceLevel,
          dailyBudgetInr: dailyBudgetInr ? Number(dailyBudgetInr) : null,
          mealsPerDay,
          weeklyPlanEnabled: wantWeeklyPlan,
          onboardingCompleted: true,
          nutritionProfile: {
            age,
            sex,
            heightCm,
            weightKg,
            targetWeightKg: targetWeightKg ? Number(targetWeightKg) : null,
            activityLevel,
            weeklyActivityDays,
            fitnessGoal,
          },
        }),
      });

      if (wantWeeklyPlan) {
        const res = await api<{ plan: { id: number } }>("/api/meal-plans/generate", {
          method: "POST",
          body: JSON.stringify({
            householdSize,
            dailyCalorieTarget: blueprint.dailyCalories,
            maxCookingTime,
            preferredCuisines: cuisines,
            dailyBudgetInr: dailyBudgetInr ? Number(dailyBudgetInr) : null,
          }),
        });
        setGeneratedPlanId(res.plan?.id ?? null);
      }

      onCompleted?.();
      if (redirectToPlan && wantWeeklyPlan) {
        setPhase("closed");
        onClose?.();
        router.push("/meal-plan");
      } else {
        setPhase("closed");
        onClose?.();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save preferences. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const chefMoodForStep = (s: number): MascotMood => {
    if (s === 1) return "wave";
    if (s === 4) return "happy";
    if (s === 5 || s === 7) return "simmer";
    if (s === 8) return "excited";
    return "happy";
  };

  const chefTipForStep = (s: number): string => {
    switch (s) {
      case 1:
        return "Pick the diet that best describes your everyday plate — I'll treat strict exclusions seriously!";
      case 2:
        return "Choose one or more goals. If two goals compete, I'll transparently show the trade-off!";
      case 3:
        return "Combine compatible eating styles like Mediterranean + Gluten-Free anytime!";
      case 4:
        return "Your health matters as much as the taste of your food. Tell me if there are any ingredients or nutritional factors I should be careful about.";
      case 5:
        return `Your live Mifflin-St Jeor blueprint updates as you slide — currently ~${blueprint.dailyCalories} kcal/day!`;
      case 6:
        return "From Karnataka Bisi Bele Bath to Punjabi Rajma Chawal — pick the regional flavors you love!";
      case 7:
        return "Why decide what to cook every single day? I can design a personalized 7-day menu using your pantry first!";
      case 8:
        return "Woohoo! Your kitchen profile is ready. Let's cook smarter together!";
      default:
        return "Let's personalize your kitchen!";
    }
  };

  const blockingConflict = conflicts.some((c) => c.severity === "error");

  return (
    <AnimatePresence>
      {phase === "welcome" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="chef-pip-welcome-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
        >
          <motion.div
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleDismiss}
            className="fixed inset-0 bg-[#30231D]/55 backdrop-blur-sm"
          />
          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
            className="relative z-10 w-full max-w-lg overflow-hidden rounded-[2.25rem] border border-[#F3D2BC] bg-gradient-to-b from-[#FFF8F0] to-[#FFFCF7] p-6 shadow-[0_30px_80px_rgba(48,35,29,0.28)] sm:p-8"
          >
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close welcome dialog"
              className="absolute top-4 right-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#EFE3D5] bg-[#FFFCF7] text-[#76675D] hover:text-[#30231D]"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex flex-col items-center text-center">
              <ChefPipMascot size="lg" mood="wave" interactive={false} message="" />
              <Badge variant="warning" className="mt-4">
                <Sparkles className="mr-1 h-3 w-3" /> SmartKitchen AI 2.0
              </Badge>
              <h2
                id="chef-pip-welcome-title"
                className="mt-3 text-2xl font-extrabold tracking-tight text-[#30231D] sm:text-3xl"
              >
                Hey there, Kitchen Explorer! 👨‍🍳
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#5C4D43] sm:text-base">
                I&apos;m <strong>Chef Pip</strong>, your personal kitchen intelligence assistant.
                Before we start cooking up something amazing, I&apos;d love to know a little about
                you! Let&apos;s personalize your food preferences, nutrition goals, and kitchen
                habits so I can recommend meals that actually fit your lifestyle.
              </p>

              <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row sm:justify-center">
                <Button
                  size="lg"
                  className="sm:flex-1"
                  onClick={() => {
                    setStep(1);
                    setPhase("wizard");
                  }}
                >
                  <Sparkles className="h-4 w-4" /> Let&apos;s Personalize My Kitchen
                </Button>
                <Button size="lg" variant="outline" onClick={handleDismiss}>
                  Maybe Later
                </Button>
              </div>
              <p className="mt-3 text-[11px] text-[#9E8E83]">
                Takes ~2 minutes · Saved securely to your kitchen profile · Editable anytime
              </p>
            </div>
          </motion.div>
        </div>
      )}

      {phase === "wizard" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-step-heading"
          className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-5"
        >
          <motion.div
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleDismiss}
            className="fixed inset-0 bg-[#30231D]/60 backdrop-blur-sm"
          />
          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.25 }}
            className="relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[2rem] border border-[#EFE3D5] bg-[#FFF8F0] shadow-[0_32px_90px_rgba(48,35,29,0.32)]"
          >
            {/* Header & Progress Bar */}
            <div className="border-b border-[#EFE3D5] bg-[#FFFCF7] px-5 py-4 sm:px-7">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F47B43] text-xs font-extrabold text-white">
                    {step}/8
                  </span>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#76675D]">
                    Chef Pip Personalization
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label="Close onboarding"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#EFE3D5] bg-[#FFF8F0] text-[#76675D] hover:text-[#30231D]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#F5ECE2]">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-[#F47B43] to-[#F06424]"
                  initial={false}
                  animate={{ width: `${(step / 8) * 100}%` }}
                  transition={{ duration: 0.35 }}
                />
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
              <div className="mb-5">
                <ChefPipMascot
                  size="sm"
                  mood={chefMoodForStep(step)}
                  interactive={false}
                  message={chefTipForStep(step)}
                />
              </div>

              {error && (
                <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  {error}
                </div>
              )}

              {conflicts.length > 0 && step >= 2 && step <= 4 && (
                <div className="mb-4 space-y-2">
                  {conflicts.map((c) => (
                    <div
                      key={c.title}
                      className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs ${
                        c.severity === "error"
                          ? "border-rose-300 bg-rose-50 text-rose-900"
                          : "border-[#F3C8AE] bg-[#FFF1E6] text-[#8E3C15]"
                      }`}
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-bold">{c.title}</p>
                        <p className="mt-0.5">{c.explanation}</p>
                        <p className="mt-1 font-semibold">Tip: {c.suggestion}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <AnimatePresence mode="wait">
                <motion.div
                  key={step}
                  initial={reduce ? false : { opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduce ? undefined : { opacity: 0, x: -18 }}
                  transition={{ duration: 0.22 }}
                >
                  {/* STEP 1 — PRIMARY DIET */}
                  {step === 1 && (
                    <div>
                      <h2 id="onboarding-step-heading" className="text-2xl font-extrabold text-[#30231D]">
                        What does your plate look like?
                      </h2>
                      <p className="mt-1 text-sm text-[#76675D]">
                        Everyone eats differently. Let&apos;s discover your food personality! (Choose one primary diet.)
                      </p>
                      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {DIET_TYPES.map((d) => {
                          const selected = primaryDiet === d.id;
                          return (
                            <motion.button
                              key={d.id}
                              type="button"
                              whileTap={reduce ? undefined : { scale: 0.98 }}
                              onClick={() => setPrimaryDiet(d.id)}
                              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-left transition ${
                                selected
                                  ? "border-[#F47B43] bg-[#FFF1E6] shadow-md ring-2 ring-[#F47B43]/30"
                                  : "border-[#EFE3D5] bg-[#FFFCF7] hover:border-[#F47B43]/50"
                              }`}
                            >
                              <span className="text-2xl">{DIET_EMOJI[d.id] ?? "🍽️"}</span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-[#30231D]">{d.label}</span>
                                  {selected && (
                                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#F47B43] text-white">
                                      <Check className="h-3.5 w-3.5" />
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-[#76675D]">
                                  {d.description}
                                </p>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* STEP 2 — NUTRITION GOALS */}
                  {step === 2 && (
                    <div>
                      <h2 id="onboarding-step-heading" className="text-2xl font-extrabold text-[#30231D]">
                        What are we cooking towards?
                      </h2>
                      <p className="mt-1 text-sm text-[#76675D]">
                        Tell me what you want your food to help you achieve. (Select all that apply.)
                      </p>
                      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {NUTRITION_GOALS.map((g) => {
                          const selected = nutritionGoals.includes(g.id);
                          return (
                            <motion.button
                              key={g.id}
                              type="button"
                              whileTap={reduce ? undefined : { scale: 0.98 }}
                              onClick={() => toggleMulti(nutritionGoals, g.id, setNutritionGoals)}
                              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 text-left transition ${
                                selected
                                  ? "border-[#F47B43] bg-[#FFF1E6] shadow-sm ring-2 ring-[#F47B43]/25"
                                  : "border-[#EFE3D5] bg-[#FFFCF7] hover:border-[#F47B43]/50"
                              }`}
                            >
                              <span className="text-2xl">{GOAL_EMOJI[g.id] ?? "✨"}</span>
                              <div className="flex-1">
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-[#30231D]">{g.label}</span>
                                  {selected && <CheckCircle2 className="h-4 w-4 text-[#F06424]" />}
                                </div>
                                <p className="mt-1 text-xs text-[#76675D]">{g.description}</p>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* STEP 3 — SPECIALIZED DIETS */}
                  {step === 3 && (
                    <div>
                      <h2 id="onboarding-step-heading" className="text-2xl font-extrabold text-[#30231D]">
                        Any special food rules?
                      </h2>
                      <p className="mt-1 text-sm text-[#76675D]">
                        Chef Pip can adapt your kitchen to your preferred eating style. (Optional — select multiple compatible preferences.)
                      </p>
                      <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        {SPECIALIZED_DIETS.map((s) => {
                          const selected = specialized.includes(s.id);
                          return (
                            <motion.button
                              key={s.id}
                              type="button"
                              whileTap={reduce ? undefined : { scale: 0.98 }}
                              onClick={() => toggleMulti(specialized, s.id, setSpecialized)}
                              className={`flex cursor-pointer items-start gap-3.5 rounded-2xl border p-5 text-left transition ${
                                selected
                                  ? "border-[#F47B43] bg-[#FFF1E6] shadow-sm ring-2 ring-[#F47B43]/25"
                                  : "border-[#EFE3D5] bg-[#FFFCF7] hover:border-[#F47B43]/50"
                              }`}
                            >
                              <span className="text-3xl">{SPECIAL_EMOJI[s.id] ?? "🥗"}</span>
                              <div className="flex-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-base font-bold text-[#30231D]">{s.label}</span>
                                  {selected && <CheckCircle2 className="h-5 w-5 text-[#F06424]" />}
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-[#76675D]">
                                  {s.description}
                                </p>
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* STEP 4 — HEALTH & ALLERGIES */}
                  {step === 4 && (
                    <div className="space-y-5">
                      <div>
                        <h2 id="onboarding-step-heading" className="flex items-center gap-2 text-2xl font-extrabold text-[#30231D]">
                          Let&apos;s take care of your health, too <Heart className="h-6 w-6 fill-[#F06424] text-[#F06424]" />
                        </h2>
                        <p className="mt-1 text-sm text-[#76675D]">
                          Optional — select any health considerations or allergies so Chef Pip filters unsafe ingredients and highlights helpful nutrition info.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {HEALTH_CONDITIONS.map((h) => {
                          const active =
                            h.id === "none"
                              ? healthConditions.length === 0
                              : healthConditions.includes(h.id);
                          return (
                            <button
                              key={h.id}
                              type="button"
                              onClick={() => toggleMulti(healthConditions, h.id, setHealthConditions)}
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                                active
                                  ? "bg-[#F47B43] text-white shadow-sm"
                                  : "border border-[#E8D8C8] bg-[#FFFCF7] text-[#30231D] hover:bg-[#FFE1CF]/40"
                              }`}
                            >
                              {active && <Check className="h-3 w-3" />}
                              {h.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid gap-4 rounded-2xl border border-[#EFE3D5] bg-[#FFFCF7] p-4 sm:grid-cols-2">
                        <div>
                          <Label>Severe Food Allergies (Hard Exclusion)</Label>
                          <div className="flex flex-wrap gap-1.5">
                            {COMMON_ALLERGENS.map((a) => {
                              const active = allergies.some((x) => x.toLowerCase() === a.toLowerCase());
                              return (
                                <button
                                  key={a}
                                  type="button"
                                  onClick={() =>
                                    setAllergies((prev) =>
                                      active
                                        ? prev.filter((x) => x.toLowerCase() !== a.toLowerCase())
                                        : [...prev, a.toLowerCase()],
                                    )
                                  }
                                  className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                                    active
                                      ? "bg-rose-600 text-white"
                                      : "bg-[#FFF8F0] text-[#5C4D43] ring-1 ring-[#EFE3D5]"
                                  }`}
                                >
                                  {a}
                                </button>
                              );
                            })}
                          </div>
                          <div className="mt-2.5 flex gap-2">
                            <Input
                              placeholder="Add custom allergen (e.g. chickpea)"
                              value={customAllergy}
                              onChange={(e) => setCustomAllergy(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  addCustomAllergy();
                                }
                              }}
                            />
                            <Button size="sm" variant="outline" onClick={addCustomAllergy}>
                              Add
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <div>
                            <Label htmlFor="onb-intol">Food Intolerances (comma-separated)</Label>
                            <Input
                              id="onb-intol"
                              placeholder="e.g. lactose, onion, mushroom"
                              value={intoleranceText}
                              onChange={(e) => setIntoleranceText(e.target.value)}
                            />
                          </div>
                          <div>
                            <Label htmlFor="onb-notes">Anything else Chef Pip should know?</Label>
                            <Input
                              id="onb-notes"
                              placeholder="Optional notes or preferences"
                              value={healthNotes}
                              onChange={(e) => setHealthNotes(e.target.value)}
                            />
                          </div>
                        </div>
                      </div>

                      {healthConditions.includes("kidney_health") && (
                        <div className="rounded-2xl border border-[#F3C8AE] bg-[#FFF1E6] p-4">
                          <Label htmlFor="onb-clinician">
                            Clinician-Provided Restrictions (Optional — Kidney / Medical Guidance)
                          </Label>
                          <Input
                            id="onb-clinician"
                            placeholder="e.g. sodium < 2000mg/day, moderate protein as advised by dietitian"
                            value={clinicianRestrictions}
                            onChange={(e) => setClinicianRestrictions(e.target.value)}
                          />
                        </div>
                      )}

                      <div className="flex items-start gap-2.5 rounded-2xl border border-[#EFE3D5] bg-[#FFFCF7] p-3.5 text-xs text-[#76675D]">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#F06424]" />
                        <p>{MEDICAL_DISCLAIMER}</p>
                      </div>
                    </div>
                  )}

                  {/* STEP 5 — PERSONAL NUTRITION PROFILE & LIVE BLUEPRINT */}
                  {step === 5 && (
                    <div className="space-y-5">
                      <div>
                        <h2 id="onboarding-step-heading" className="text-2xl font-extrabold text-[#30231D]">
                          Let&apos;s calculate your nutrition needs!
                        </h2>
                        <p className="mt-1 text-sm text-[#76675D]">
                          Chef Pip estimates your daily BMR, TDEE, and macro targets using Mifflin-St Jeor.
                        </p>
                      </div>

                      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
                        <div className="space-y-3 rounded-2xl border border-[#EFE3D5] bg-[#FFFCF7] p-4">
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div>
                              <Label htmlFor="np-age">Age</Label>
                              <Input
                                id="np-age"
                                type="number"
                                min={14}
                                max={100}
                                value={age}
                                onChange={(e) => setAge(Number(e.target.value) || 25)}
                              />
                            </div>
                            <div>
                              <Label htmlFor="np-sex">Metabolic Sex</Label>
                              <select
                                id="np-sex"
                                value={sex}
                                onChange={(e) => setSex(e.target.value as MetabolicSex)}
                                className="flex h-10 w-full rounded-2xl border border-[#E8D8C8] bg-[#FFFCF7] px-3 text-sm text-[#30231D]"
                              >
                                <option value="female">Female</option>
                                <option value="male">Male</option>
                                <option value="other">Neutral</option>
                              </select>
                            </div>
                            <div>
                              <Label htmlFor="np-height">Height (cm)</Label>
                              <Input
                                id="np-height"
                                type="number"
                                min={120}
                                max={230}
                                value={heightCm}
                                onChange={(e) => setHeightCm(Number(e.target.value) || 170)}
                              />
                            </div>
                            <div>
                              <Label htmlFor="np-weight">Weight (kg)</Label>
                              <Input
                                id="np-weight"
                                type="number"
                                min={30}
                                max={250}
                                value={weightKg}
                                onChange={(e) => setWeightKg(Number(e.target.value) || 68)}
                              />
                            </div>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <Label htmlFor="np-target">Target Weight (kg, optional)</Label>
                              <Input
                                id="np-target"
                                type="number"
                                placeholder="Optional"
                                value={targetWeightKg}
                                onChange={(e) => setTargetWeightKg(e.target.value)}
                              />
                            </div>
                            <div>
                              <Label htmlFor="np-days">Active Days / Week</Label>
                              <Input
                                id="np-days"
                                type="number"
                                min={0}
                                max={7}
                                value={weeklyActivityDays}
                                onChange={(e) => setWeeklyActivityDays(Number(e.target.value) || 0)}
                              />
                            </div>
                          </div>

                          <div>
                            <Label>Activity Level</Label>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                              {(Object.keys(ACTIVITY_MULTIPLIERS) as ActivityLevel[]).map((lvl) => (
                                <button
                                  key={lvl}
                                  type="button"
                                  onClick={() => setActivityLevel(lvl)}
                                  className={`cursor-pointer rounded-xl border p-2.5 text-left text-xs transition ${
                                    activityLevel === lvl
                                      ? "border-[#F47B43] bg-[#FFF1E6] font-bold text-[#30231D]"
                                      : "border-[#EFE3D5] bg-[#FFF8F0] text-[#76675D]"
                                  }`}
                                >
                                  {ACTIVITY_MULTIPLIERS[lvl].label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <Label>Primary Fitness Goal</Label>
                            <div className="flex flex-wrap gap-2">
                              {FITNESS_GOALS.map((g) => (
                                <button
                                  key={g.id}
                                  type="button"
                                  onClick={() => setFitnessGoal(g.id)}
                                  className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                                    fitnessGoal === g.id
                                      ? "bg-[#F47B43] text-white"
                                      : "bg-[#FFF8F0] text-[#5C4D43] ring-1 ring-[#EFE3D5]"
                                  }`}
                                >
                                  {g.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* Live Daily Nutrition Blueprint Preview */}
                        <div className="flex flex-col justify-between rounded-2xl border border-[#F3C8AE] bg-gradient-to-br from-[#FFF1E6] via-[#FFFCF7] to-[#DDEBDD]/40 p-5">
                          <div>
                            <Badge variant="warning">Your Daily Nutrition Blueprint</Badge>
                            <div className="mt-3 flex items-baseline gap-2">
                              <span className="text-4xl font-extrabold text-[#30231D]">
                                {blueprint.dailyCalories.toLocaleString()}
                              </span>
                              <span className="text-sm font-semibold text-[#76675D]">kcal / day</span>
                            </div>
                            <p className="mt-1 text-xs text-[#76675D]">
                              BMR {blueprint.bmr} kcal · Estimated TDEE {blueprint.tdee} kcal
                            </p>

                            <div className="mt-4 space-y-2.5">
                              {[
                                { label: "Protein", g: blueprint.proteinG, pct: blueprint.macroPercentages.protein, bar: "bg-[#F47B43]" },
                                { label: "Carbohydrates", g: blueprint.carbsG, pct: blueprint.macroPercentages.carbs, bar: "bg-[#30231D]" },
                                { label: "Fat", g: blueprint.fatG, pct: blueprint.macroPercentages.fat, bar: "bg-[#4A8B5C]" },
                              ].map((m) => (
                                <div key={m.label}>
                                  <div className="flex justify-between text-xs font-bold text-[#30231D]">
                                    <span>{m.label}</span>
                                    <span>
                                      {m.g} g ({m.pct}%)
                                    </span>
                                  </div>
                                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#EFE3D5]">
                                    <div className={`h-full rounded-full ${m.bar}`} style={{ width: `${m.pct}%` }} />
                                  </div>
                                </div>
                              ))}
                            </div>

                            <div className="mt-3 flex gap-3 text-xs font-semibold text-[#234B30]">
                              <span className="rounded-xl bg-[#DDEBDD] px-2.5 py-1">
                                Fiber ~{blueprint.fiberG} g
                              </span>
                              <span className="rounded-xl bg-[#DDEBDD] px-2.5 py-1">
                                Hydration ~{blueprint.waterLiters} L
                              </span>
                            </div>
                          </div>

                          <p className="mt-4 rounded-xl bg-[#FFFCF7]/90 p-3 text-[11px] leading-relaxed text-[#5C4D43]">
                            <strong>Why these targets?</strong> {blueprint.rationale}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* STEP 6 — KITCHEN PREFERENCES */}
                  {step === 6 && (
                    <div className="space-y-5">
                      <div>
                        <h2 id="onboarding-step-heading" className="text-2xl font-extrabold text-[#30231D]">
                          How does your kitchen work?
                        </h2>
                        <p className="mt-1 text-sm text-[#76675D]">
                          Tell Chef Pip your household size, favorite Indian regional &amp; world cuisines, time, and equipment.
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-3">
                        <div className="rounded-2xl border border-[#EFE3D5] bg-[#FFFCF7] p-3.5">
                          <Label htmlFor="k-size">Cooking for (people)</Label>
                          <Input
                            id="k-size"
                            type="number"
                            min={1}
                            max={15}
                            value={householdSize}
                            onChange={(e) => setHouseholdSize(Math.max(1, Number(e.target.value) || 1))}
                          />
                        </div>
                        <div className="rounded-2xl border border-[#EFE3D5] bg-[#FFFCF7] p-3.5">
                          <Label htmlFor="k-meals">Meals per day</Label>
                          <Input
                            id="k-meals"
                            type="number"
                            min={1}
                            max={6}
                            value={mealsPerDay}
                            onChange={(e) => setMealsPerDay(Math.max(1, Math.min(6, Number(e.target.value) || 4)))}
                          />
                        </div>
                        <div className="rounded-2xl border border-[#EFE3D5] bg-[#FFFCF7] p-3.5">
                          <Label htmlFor="k-budget">Daily Budget (₹, optional)</Label>
                          <Input
                            id="k-budget"
                            type="number"
                            placeholder="e.g. 300"
                            value={dailyBudgetInr}
                            onChange={(e) => setDailyBudgetInr(e.target.value)}
                          />
                        </div>
                      </div>

                      <div>
                        <Label>Preferred Cuisines (Indian Regional &amp; Global)</Label>
                        <div className="flex flex-wrap gap-2">
                          {INDIAN_REGIONAL_CUISINES.map((c) => {
                            const active = cuisines.includes(c.id);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => toggleMulti(cuisines, c.id, setCuisines)}
                                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                                  active
                                    ? "bg-[#F47B43] text-white"
                                    : "border border-[#E8D8C8] bg-[#FFFCF7] text-[#30231D] hover:bg-[#FFE1CF]/40"
                                }`}
                              >
                                {c.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <Label>Preferred Cooking Time</Label>
                          <div className="flex flex-wrap gap-2">
                            {COOKING_TIME_OPTIONS.map((t) => (
                              <button
                                key={t.minutes}
                                type="button"
                                onClick={() => setMaxCookingTime(t.minutes)}
                                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold ${
                                  maxCookingTime === t.minutes
                                    ? "bg-[#30231D] text-white"
                                    : "bg-[#FFFCF7] text-[#5C4D43] ring-1 ring-[#EFE3D5]"
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <Label>Preferred Spice Level</Label>
                          <div className="flex flex-wrap gap-2">
                            {[
                              { v: 0, l: "Mild" },
                              { v: 1, l: "Light Spice" },
                              { v: 2, l: "Medium" },
                              { v: 3, l: "Spicy 🌶️" },
                            ].map((s) => (
                              <button
                                key={s.v}
                                type="button"
                                onClick={() => setSpiceLevel(s.v)}
                                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold ${
                                  spiceLevel === s.v
                                    ? "bg-[#F47B43] text-white"
                                    : "bg-[#FFFCF7] text-[#5C4D43] ring-1 ring-[#EFE3D5]"
                                }`}
                              >
                                {s.l}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <Label>Equipment Available</Label>
                          <div className="flex flex-wrap gap-2">
                            {EQUIPMENT_OPTIONS.map((eq) => {
                              const active = equipment.includes(eq);
                              return (
                                <button
                                  key={eq}
                                  type="button"
                                  onClick={() => toggleMulti(equipment, eq, setEquipment)}
                                  className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${
                                    active
                                      ? "bg-[#234B30] text-white"
                                      : "bg-[#FFFCF7] text-[#5C4D43] ring-1 ring-[#EFE3D5]"
                                  }`}
                                >
                                  {eq}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <Label>Preferred Meal Focus</Label>
                          <div className="flex flex-wrap gap-2">
                            {MEAL_TYPE_OPTIONS.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setPreferredMeal(m.id)}
                                className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-semibold ${
                                  preferredMeal === m.id
                                    ? "bg-[#F47B43] text-white"
                                    : "bg-[#FFFCF7] text-[#5C4D43] ring-1 ring-[#EFE3D5]"
                                }`}
                              >
                                {m.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* STEP 7 — WEEKLY MEAL PLAN */}
                  {step === 7 && (
                    <div className="space-y-5">
                      <div>
                        <h2 id="onboarding-step-heading" className="text-2xl font-extrabold text-[#30231D]">
                          Shall we plan your entire week?
                        </h2>
                        <p className="mt-1 text-sm text-[#76675D]">
                          Would you like Chef Pip to create a complete 7-day Monday–Sunday meal plan with macros, ingredient reuse, and a weekly shopping list?
                        </p>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setWantWeeklyPlan(true)}
                          className={`flex cursor-pointer flex-col items-start rounded-3xl border p-6 text-left transition ${
                            wantWeeklyPlan
                              ? "border-[#F47B43] bg-[#FFF1E6] shadow-md ring-2 ring-[#F47B43]/30"
                              : "border-[#EFE3D5] bg-[#FFFCF7]"
                          }`}
                        >
                          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F47B43] text-white">
                            <CalendarDays className="h-6 w-6" />
                          </div>
                          <h3 className="mt-4 text-lg font-extrabold text-[#30231D]">
                            Yes! Plan My Entire Week
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#76675D]">
                            Generates Monday–Sunday Breakfast, Lunch, Snack &amp; Dinner tuned to{" "}
                            <strong>{blueprint.dailyCalories} kcal/day</strong>, using your pantry first with one-click swaps.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => setWantWeeklyPlan(false)}
                          className={`flex cursor-pointer flex-col items-start rounded-3xl border p-6 text-left transition ${
                            !wantWeeklyPlan
                              ? "border-[#F47B43] bg-[#FFF1E6] shadow-md ring-2 ring-[#F47B43]/30"
                              : "border-[#EFE3D5] bg-[#FFFCF7]"
                          }`}
                        >
                          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DDEBDD] text-[#234B30]">
                            <Utensils className="h-6 w-6" />
                          </div>
                          <h3 className="mt-4 text-lg font-extrabold text-[#30231D]">
                            Just Recommend Recipes for Now
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-[#76675D]">
                            Save my diet, macros, and kitchen profile and let me explore recipes and Predictive Food Intelligence at my own pace.
                          </p>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* STEP 8 — PERSONALIZATION REVEAL */}
                  {step === 8 && (
                    <div className="space-y-5">
                      <div className="text-center">
                        <Badge variant="success" className="mb-2">
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Ready to Save
                        </Badge>
                        <h2 id="onboarding-step-heading" className="text-3xl font-extrabold text-[#30231D]">
                          Your kitchen is officially personalized!
                        </h2>
                        <p className="mt-1 text-sm text-[#76675D]">
                          Review your SmartKitchen 2.0 blueprint below before entering your kitchen.
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <SummaryTile
                          label="Primary Diet"
                          value={DIET_TYPES.find((d) => d.id === primaryDiet)?.label ?? "No Restriction"}
                        />
                        <SummaryTile
                          label="Daily Calories & Macros"
                          value={`${blueprint.dailyCalories} kcal · P ${blueprint.proteinG}g · C ${blueprint.carbsG}g · F ${blueprint.fatG}g`}
                        />
                        <SummaryTile
                          label="Nutrition Goals"
                          value={
                            nutritionGoals.length > 0
                              ? nutritionGoals.map((g) => g.replace(/_/g, " ")).join(", ")
                              : "Balanced eating"
                          }
                        />
                        <SummaryTile
                          label="Specialized & Health"
                          value={
                            [...specialized, ...healthConditions.filter((h) => h !== "none")].length > 0
                              ? [...specialized, ...healthConditions.filter((h) => h !== "none")]
                                  .map((x) => x.replace(/_/g, " "))
                                  .join(", ")
                              : "None specified"
                          }
                        />
                        <SummaryTile
                          label="Allergies (Hard Filter)"
                          value={allergies.length > 0 ? allergies.join(", ") : "None declared"}
                        />
                        <SummaryTile
                          label="Kitchen & Weekly Plan"
                          value={`${householdSize} people · ≤${maxCookingTime} min · ${wantWeeklyPlan ? "7-Day Plan ON" : "On-demand"}`}
                        />
                      </div>

                      {generatedPlanId && (
                        <p className="rounded-xl bg-[#DDEBDD] px-4 py-2 text-center text-xs font-semibold text-[#234B30]">
                          Your 7-day meal plan #{generatedPlanId} has been created!
                        </p>
                      )}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE3D5] bg-[#FFFCF7] px-5 py-4 sm:px-7">
              <div className="flex items-center gap-2">
                {step > 1 && (
                  <Button variant="outline" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={saving}>
                    <ArrowLeft className="h-4 w-4" /> Back
                  </Button>
                )}
                {step < 8 && (
                  <Button variant="ghost" onClick={() => setStep((s) => Math.min(8, s + 1))} disabled={saving}>
                    Skip step
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                {step < 8 ? (
                  <Button
                    onClick={() => setStep((s) => Math.min(8, s + 1))}
                    disabled={blockingConflict}
                  >
                    Save &amp; Continue <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <>
                    {wantWeeklyPlan && (
                      <Button
                        variant="warm"
                        disabled={saving}
                        onClick={() => void saveAllAndFinish(true)}
                      >
                        <CalendarDays className="h-4 w-4 text-[#F06424]" />
                        {saving ? "Building 7-Day Plan…" : "Save & Open Weekly Plan"}
                      </Button>
                    )}
                    <Button disabled={saving} onClick={() => void saveAllAndFinish(false)}>
                      <ChefHat className="h-4 w-4" />
                      {saving ? "Saving…" : "Enter My Smart Kitchen"}
                    </Button>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#EFE3D5] bg-[#FFFCF7] p-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[#76675D]">{label}</p>
      <p className="mt-1 text-sm font-bold capitalize text-[#30231D]">{value}</p>
    </div>
  );
}

export { Flame };

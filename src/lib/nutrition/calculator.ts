import type {
  ActivityLevel,
  FitnessGoal,
  MetabolicSex,
  NutritionBlueprint,
  NutritionProfileInput,
} from "@/types";

export const KCAL_PER_G_PROTEIN = 4;
export const KCAL_PER_G_CARB = 4;
export const KCAL_PER_G_FAT = 9;

export const MEDICAL_DISCLAIMER =
  "Calorie and macronutrient targets are evidence-informed starting estimates based on general equations (Mifflin-St Jeor), not medical prescriptions. They do not diagnose, treat, cure, or prevent any condition. Consult a registered dietitian or physician for individualized medical nutrition therapy.";

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, { factor: number; label: string; description: string }> = {
  sedentary: { factor: 1.2, label: "Sedentary", description: "Desk job, minimal planned exercise" },
  lightly_active: { factor: 1.375, label: "Lightly Active", description: "Light exercise 1–3 days/week" },
  moderately_active: { factor: 1.55, label: "Moderately Active", description: "Moderate training 3–5 days/week" },
  very_active: { factor: 1.725, label: "Very Active", description: "Hard exercise 6–7 days/week" },
  extremely_active: { factor: 1.9, label: "Extremely Active", description: "Physical job or twice-daily training" },
};

export const FITNESS_GOALS: Array<{ id: FitnessGoal; label: string; description: string }> = [
  { id: "maintain_weight", label: "Maintain Weight", description: "Stay energized around your daily expenditure" },
  { id: "lose_weight", label: "Lose Weight", description: "Sustainable moderate deficit while protecting protein" },
  { id: "build_muscle", label: "Build Muscle", description: "Higher protein with a lean calorie surplus" },
  { id: "general_fitness", label: "General Fitness", description: "Balanced macros tuned to your activity level" },
  { id: "improve_balance", label: "Improve Nutritional Balance", description: "Steady energy, higher fiber, whole foods" },
];

const SENSITIVE_HEALTH_CONDITIONS = new Set([
  "kidney_health",
  "diabetes",
  "prediabetes",
  "hypotension",
  "thyroid",
  "pcos",
  "heart_health",
]);

/**
 * Mifflin-St Jeor Basal Metabolic Rate (kcal/day).
 * Male:   10*weight(kg) + 6.25*height(cm) - 5*age(y) + 5
 * Female: 10*weight(kg) + 6.25*height(cm) - 5*age(y) - 161
 * Other:  midpoint (-78) to provide a transparent neutral estimate.
 */
export function calculateBmr(input: {
  weightKg: number;
  heightCm: number;
  age: number;
  sex: MetabolicSex;
}): number {
  const weight = Math.max(30, Math.min(250, input.weightKg));
  const height = Math.max(120, Math.min(230, input.heightCm));
  const age = Math.max(14, Math.min(100, input.age));
  const offset = input.sex === "male" ? 5 : input.sex === "female" ? -161 : -78;
  return Math.round(10 * weight + 6.25 * height - 5 * age + offset);
}

export function calculateTdee(bmr: number, activityLevel: ActivityLevel): number {
  const mult = ACTIVITY_MULTIPLIERS[activityLevel]?.factor ?? 1.55;
  return Math.round(bmr * mult);
}

/**
 * Complete deterministic nutrition & macro blueprint calculator.
 */
export function calculateNutritionBlueprint(input: NutritionProfileInput): NutritionBlueprint {
  const bmr = calculateBmr({
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    age: input.age,
    sex: input.sex,
  });
  const tdee = calculateTdee(bmr, input.activityLevel);
  const bmi = input.weightKg / Math.pow(input.heightCm / 100, 2);

  const healthSet = new Set((input.healthConditions ?? []).filter((h) => h && h !== "none"));
  const hasSensitiveCondition = [...healthSet].some((h) => SENSITIVE_HEALTH_CONDITIONS.has(h));
  const specialized = new Set(input.specializedDiets ?? []);
  const goals = new Set(input.nutritionGoals ?? []);
  const isKeto = specialized.has("keto");
  const isLowCarb = goals.has("low_carb");
  const isLowFat = goals.has("low_fat");
  const isHighProtein = goals.has("high_protein") || goals.has("muscle_building");
  const isKidney = healthSet.has("kidney_health");

  const safetyWarnings: string[] = [];

  if (isKidney) {
    safetyWarnings.push(
      "Kidney health noted: SmartKitchen does not auto-prescribe potassium, phosphorus, sodium, or protein limits because individual needs vary widely. Follow your nephrologist or dietitian's specific targets.",
    );
  }
  if (healthSet.has("diabetes") || healthSet.has("prediabetes")) {
    safetyWarnings.push(
      "Blood sugar management noted: pay close attention to per-meal carbohydrates, added sugar, and fiber. Estimates are informational only.",
    );
  }
  if (healthSet.has("hypertension") || healthSet.has("heart_health")) {
    safetyWarnings.push(
      "Blood pressure / heart health noted: recipes prioritize lower estimated sodium and balanced fats.",
    );
  }

  // Determine goal-adjusted calories with safety guardrails.
  // Primary fitnessGoal always takes precedence over secondary nutritionGoals tags.
  let dailyCalories = tdee;
  let goalAdjustmentNote = "Aligned closely with your estimated Total Daily Energy Expenditure (TDEE) for weight maintenance.";

  const wantsBuildMuscle =
    input.fitnessGoal === "build_muscle" ||
    (input.fitnessGoal === "maintain_weight" && goals.has("muscle_building") && !goals.has("weight_loss"));
  const wantsLoseWeight =
    input.fitnessGoal === "lose_weight" ||
    (input.fitnessGoal !== "build_muscle" && goals.has("weight_loss"));

  if (wantsBuildMuscle) {
    const surplus = hasSensitiveCondition ? 150 : 250;
    dailyCalories = tdee + surplus;
    goalAdjustmentNote = `Adds a lean +${surplus} kcal/day surplus above TDEE to fuel muscle recovery and strength gains.`;
    if (goals.has("weight_loss") || goals.has("low_calorie")) {
      safetyWarnings.push(
        "Primary goal Muscle Building was prioritized over Weight Loss / Low Calorie so your calorie target supports lean mass recovery.",
      );
    }
  } else if (wantsLoseWeight) {
    if (bmi < 19) {
      dailyCalories = tdee;
      goalAdjustmentNote =
        "Because your current weight-to-height ratio is already lean, Chef Pip kept calories at maintenance rather than suggesting a deficit.";
      safetyWarnings.push("Avoid aggressive calorie restriction at lower body weights; consult a healthcare professional.");
    } else if (hasSensitiveCondition) {
      // Gentle conservative deficit when health conditions are selected
      const deficit = Math.min(250, Math.round(tdee * 0.12));
      dailyCalories = Math.max(bmr, tdee - deficit);
      goalAdjustmentNote = `Used a conservative ${deficit} kcal/day deficit (instead of an aggressive cut) because health considerations are active.`;
    } else {
      const deficit = Math.min(450, Math.max(250, Math.round(tdee * 0.17)));
      const floor = input.sex === "female" ? 1350 : 1550;
      dailyCalories = Math.max(floor, bmr, tdee - deficit);
      goalAdjustmentNote = `Applies a moderate ${tdee - dailyCalories} kcal/day deficit (~15–18% below TDEE) to support steady weight loss while preserving lean mass.`;
    }
  } else if (input.fitnessGoal === "general_fitness") {
    dailyCalories = tdee;
    goalAdjustmentNote = "Calibrated to your estimated TDEE to sustain workouts and steady daily energy.";
  } else if (input.fitnessGoal === "improve_balance") {
    dailyCalories = tdee;
    goalAdjustmentNote = "Balanced around your TDEE with an emphasis on fiber-rich whole foods and steady macros.";
  }

  // Protein calculation (g/kg body weight, evidence-informed)
  let proteinPerKg = 1.2;
  if (isKidney) {
    // Conservative standard baseline; never push high protein automatically for kidney concerns
    proteinPerKg = 0.85;
  } else if (input.fitnessGoal === "build_muscle" || goals.has("muscle_building")) {
    proteinPerKg = 1.85; // within 1.6–2.2 g/kg/day
  } else if (input.fitnessGoal === "lose_weight" || goals.has("weight_loss") || isHighProtein) {
    proteinPerKg = 1.6;
  } else if (input.activityLevel === "very_active" || input.activityLevel === "extremely_active") {
    proteinPerKg = 1.5;
  }

  let proteinG = Math.round(input.weightKg * proteinPerKg);
  // Keep protein within safe 12%–38% energy bounds
  const minProteinG = Math.round((dailyCalories * 0.14) / KCAL_PER_G_PROTEIN);
  const maxProteinG = Math.round((dailyCalories * (isKidney ? 0.2 : 0.36)) / KCAL_PER_G_PROTEIN);
  proteinG = Math.max(minProteinG, Math.min(maxProteinG, proteinG));

  // Fat & Carbohydrate calculation based on specialized diets + nutrition goals
  let fatG: number;
  let carbsG: number;

  if (isKeto) {
    // Keto: cap net carbs around 25g/day (<= 20g per meal), remainder from healthy fats
    carbsG = Math.min(35, Math.max(20, Math.round((dailyCalories * 0.06) / KCAL_PER_G_CARB)));
    const remainingForFat = Math.max(dailyCalories * 0.45, dailyCalories - proteinG * KCAL_PER_G_PROTEIN - carbsG * KCAL_PER_G_CARB);
    fatG = Math.round(remainingForFat / KCAL_PER_G_FAT);
    if (isLowFat) {
      safetyWarnings.push(
        "Keto and Low Fat conflict nutritionally because Keto relies on healthy fats for energy. Keto carbohydrate limits were prioritized; consider adjusting one goal.",
      );
    }
  } else if (isLowCarb) {
    const fatPct = isLowFat ? 0.25 : 0.35;
    fatG = Math.round((dailyCalories * fatPct) / KCAL_PER_G_FAT);
    const remainingKcal = Math.max(dailyCalories * 0.15, dailyCalories - proteinG * KCAL_PER_G_PROTEIN - fatG * KCAL_PER_G_FAT);
    carbsG = Math.min(130, Math.round(remainingKcal / KCAL_PER_G_CARB));
    // Re-absorb any leftover calories into fat if needed
    const leftover = dailyCalories - (proteinG * 4 + carbsG * 4 + fatG * 9);
    if (leftover > 45 && !isLowFat) {
      fatG += Math.round(leftover / KCAL_PER_G_FAT);
    }
  } else {
    let fatPct = 0.28;
    if (isLowFat || healthSet.has("high_cholesterol") || healthSet.has("fatty_liver")) {
      fatPct = 0.22;
    } else if (specialized.has("mediterranean")) {
      fatPct = 0.32;
    } else if (input.fitnessGoal === "build_muscle") {
      fatPct = 0.25;
    }
    fatG = Math.max(35, Math.round((dailyCalories * fatPct) / KCAL_PER_G_FAT));
    const remainingKcal = Math.max(
      dailyCalories * 0.2,
      dailyCalories - proteinG * KCAL_PER_G_PROTEIN - fatG * KCAL_PER_G_FAT,
    );
    carbsG = Math.round(remainingKcal / KCAL_PER_G_CARB);
  }

  // Recalculate exact total calories from rounded macros for internal consistency
  const macroCalories = proteinG * KCAL_PER_G_PROTEIN + carbsG * KCAL_PER_G_CARB + fatG * KCAL_PER_G_FAT;
  const macroPercentages = {
    protein: Math.round(((proteinG * KCAL_PER_G_PROTEIN) / Math.max(macroCalories, 1)) * 100),
    carbs: Math.round(((carbsG * KCAL_PER_G_CARB) / Math.max(macroCalories, 1)) * 100),
    fat: Math.round(((fatG * KCAL_PER_G_FAT) / Math.max(macroCalories, 1)) * 100),
  };

  // Fiber: ~14g per 1000 kcal (standard Dietary Guidelines guidance), capped 22–42g
  const fiberG = Math.max(22, Math.min(42, Math.round((dailyCalories / 1000) * 14)));
  // Water guidance: ~33 ml per kg body weight (+0.3L for very active)
  const activityWaterBonus =
    input.activityLevel === "very_active" || input.activityLevel === "extremely_active" ? 0.4 : 0;
  const waterLiters = Math.round((input.weightKg * 0.033 + activityWaterBonus) * 10) / 10;

  const rationaleParts = [
    `Based on Mifflin-St Jeor, your estimated Basal Metabolic Rate (BMR) is ${bmr} kcal/day and your ${ACTIVITY_MULTIPLIERS[input.activityLevel]?.label.toLowerCase() ?? "moderately active"} Total Daily Energy Expenditure (TDEE) is ${tdee} kcal/day.`,
    goalAdjustmentNote,
    `Protein is set to ${proteinG}g (${Math.round((proteinG / Math.max(input.weightKg, 1)) * 10) / 10} g/kg) with ${carbsG}g carbs and ${fatG}g healthy fats.`,
  ];
  if (input.clinicianRestrictions?.trim()) {
    rationaleParts.push("Your clinician-provided notes are saved and respected alongside these starting targets.");
  }

  return {
    bmr,
    tdee,
    dailyCalories,
    proteinG,
    carbsG,
    fatG,
    fiberG,
    waterLiters,
    macroPercentages,
    rationale: rationaleParts.join(" "),
    goalAdjustmentNote,
    safetyWarnings,
    medicalDisclaimer: MEDICAL_DISCLAIMER,
  };
}

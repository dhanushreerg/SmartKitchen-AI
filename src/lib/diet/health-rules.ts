export interface HealthConditionDef {
  id: string;
  label: string;
  category: "metabolic" | "cardio" | "digestive" | "organ" | "allergy" | "other";
  guidance: string;
  /** Non-diagnostic dietary emphasis applied softly unless allergy/celiac/lactose */
  autoHardExclude?: "gluten_free" | "dairy_free";
}

export const HEALTH_CONDITIONS: HealthConditionDef[] = [
  { id: "none", label: "None", category: "other", guidance: "No specific health considerations selected." },
  {
    id: "diabetes",
    label: "Diabetes / Blood Sugar Management",
    category: "metabolic",
    guidance: "Prioritizes transparent carbs, lower added sugar, and higher fiber.",
  },
  {
    id: "prediabetes",
    label: "Prediabetes",
    category: "metabolic",
    guidance: "Favors lower-sugar, fiber-balanced meals with steady glycemic load.",
  },
  {
    id: "hypertension",
    label: "High Blood Pressure (Hypertension)",
    category: "cardio",
    guidance: "Highlights lower estimated sodium and vegetable-forward dishes.",
  },
  {
    id: "hypotension",
    label: "Low Blood Pressure (Hypotension)",
    category: "cardio",
    guidance: "Avoids aggressive calorie deficits and highlights balanced hydration.",
  },
  {
    id: "high_cholesterol",
    label: "High Cholesterol",
    category: "cardio",
    guidance: "Favors lower saturated-fat meals, legumes, whole grains, and fiber.",
  },
  {
    id: "high_triglycerides",
    label: "High Triglycerides",
    category: "cardio",
    guidance: "Favors lower added sugars and refined carbohydrates.",
  },
  {
    id: "heart_health",
    label: "Heart Health Considerations",
    category: "cardio",
    guidance: "Prioritizes Mediterranean-style fats, fiber, and moderated sodium.",
  },
  {
    id: "kidney_health",
    label: "Kidney Health Considerations",
    category: "organ",
    guidance: "Does not impose universal K/P/Na rules automatically; supports your clinician's specific restrictions.",
  },
  {
    id: "fatty_liver",
    label: "Fatty Liver",
    category: "organ",
    guidance: "Favors whole-food meals with lower added sugar and moderate fats.",
  },
  {
    id: "pcos",
    label: "PCOS",
    category: "metabolic",
    guidance: "Prioritizes protein + fiber balance and moderate glycemic load.",
  },
  {
    id: "thyroid",
    label: "Thyroid-Related Dietary Considerations",
    category: "metabolic",
    guidance: "Avoids extreme restriction and supports balanced daily nutrition.",
  },
  {
    id: "gerd",
    label: "Acid Reflux / GERD",
    category: "digestive",
    guidance: "Prefers milder spice levels and less greasy preparations.",
  },
  {
    id: "lactose_intolerance",
    label: "Lactose Intolerance",
    category: "digestive",
    guidance: "Excludes dairy ingredients (milk, cheese, cream, paneer, butter, yogurt).",
    autoHardExclude: "dairy_free",
  },
  {
    id: "celiac",
    label: "Gluten Sensitivity / Celiac Disease",
    category: "digestive",
    guidance: "Strictly excludes gluten-containing grains (wheat, bread, pasta, semolina, barley, rye).",
    autoHardExclude: "gluten_free",
  },
  {
    id: "food_allergies",
    label: "Food Allergies",
    category: "allergy",
    guidance: "Specify exact allergens below — treated as mandatory hard exclusions.",
  },
  {
    id: "food_intolerances",
    label: "Food Intolerances",
    category: "allergy",
    guidance: "Specify exact ingredients you do not tolerate well.",
  },
  {
    id: "iron_deficiency",
    label: "Iron Deficiency Considerations",
    category: "other",
    guidance: "Highlights iron-rich plant & animal sources (spinach, lentils, chickpeas, ragi, eggs).",
  },
  {
    id: "other",
    label: "Other Dietary Restrictions",
    category: "other",
    guidance: "Describe additional guidance in the notes field below.",
  },
];

export const COMMON_ALLERGENS = [
  "Peanuts",
  "Tree nuts",
  "Soy",
  "Milk",
  "Eggs",
  "Shellfish",
  "Wheat",
  "Fish",
  "Sesame",
  "Mustard",
];

export const INDIAN_REGIONAL_CUISINES = [
  { id: "south_indian", label: "South Indian" },
  { id: "north_indian", label: "North Indian" },
  { id: "karnataka", label: "Karnataka" },
  { id: "andhra", label: "Andhra" },
  { id: "telangana", label: "Telangana" },
  { id: "tamil", label: "Tamil Nadu" },
  { id: "kerala", label: "Kerala" },
  { id: "maharashtrian", label: "Maharashtrian" },
  { id: "bengali", label: "Bengali" },
  { id: "gujarati", label: "Gujarati" },
  { id: "punjabi", label: "Punjabi" },
  { id: "rajasthani", label: "Rajasthani" },
  { id: "indo_chinese", label: "Indo-Chinese" },
  { id: "continental", label: "Continental" },
  { id: "mediterranean", label: "Mediterranean" },
  { id: "italian", label: "Italian" },
  { id: "mexican", label: "Mexican" },
  { id: "asian", label: "Asian" },
];

export interface PreferenceConflict {
  severity: "error" | "tradeoff";
  title: string;
  explanation: string;
  suggestion: string;
}

/**
 * Validates dietary, specialized, and goal selections for incompatibilities or trade-offs.
 */
export function detectPreferenceConflicts(input: {
  primaryDiet: string;
  specialized: string[];
  nutritionGoals: string[];
  healthConditions?: string[];
}): PreferenceConflict[] {
  const conflicts: PreferenceConflict[] = [];
  const spec = new Set(input.specialized);
  const goals = new Set(input.nutritionGoals);
  const health = new Set(input.healthConditions ?? []);

  if (spec.has("keto") && goals.has("low_fat")) {
    conflicts.push({
      severity: "error",
      title: "Keto conflicts with Low Fat",
      explanation:
        "Keto restricts carbohydrates tightly and relies on dietary fat for energy, while Low Fat caps fat at 12g/serving.",
      suggestion: "Keep either Keto OR Low Fat (or switch Keto to Low Carbohydrate).",
    });
  }

  if (input.primaryDiet === "vegan" && spec.has("keto")) {
    conflicts.push({
      severity: "tradeoff",
      title: "Vegan + Keto is very restrictive",
      explanation:
        "Most plant protein sources (lentils, chickpeas, beans) contain carbohydrates. Recipe variety will be narrower.",
      suggestion: "Consider Vegan + Low Carbohydrate for better protein variety (tofu, greens, seeds).",
    });
  }

  if (goals.has("muscle_building") && goals.has("low_calorie")) {
    conflicts.push({
      severity: "tradeoff",
      title: "Muscle Building vs. Low Calorie trade-off",
      explanation:
        "Muscle building generally needs higher total calories alongside ≥30g protein, whereas Low Calorie caps meals at 350 kcal.",
      suggestion: "We will prioritize protein density first and keep meals lean.",
    });
  }

  if (input.primaryDiet === "jain" && spec.has("keto")) {
    conflicts.push({
      severity: "tradeoff",
      title: "Jain + Keto narrows recipe options",
      explanation:
        "Excluding root vegetables, onion, garlic, and most grains leaves a focused set of paneer, leafy-green, and gourd dishes.",
      suggestion: "Chef Pip will prioritize Jain-safe low-carb recipes and AI-generated options.",
    });
  }

  if (health.has("kidney_health") && (goals.has("high_protein") || goals.has("muscle_building"))) {
    conflicts.push({
      severity: "tradeoff",
      title: "Kidney health + High Protein notice",
      explanation:
        "Some kidney conditions require moderating protein intake. SmartKitchen uses a conservative protein baseline until you specify clinician targets.",
      suggestion: "Confirm your daily protein target with your healthcare provider.",
    });
  }

  return conflicts;
}

/**
 * Evaluate recipe suitability against selected health considerations.
 * Returns hard exclusions (celiac, lactose intolerance) + soft score bonus + transparent health notes.
 */
export function evaluateHealthSuitability(
  recipe: {
    spiceLevel: number;
    nutrition: { calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number; sodium?: number };
    ingredients: Array<{ canonicalName: string }>;
  },
  healthConditions: string[],
): { scoreBonus: number; notes: string[]; cautions: string[] } {
  const active = new Set(healthConditions.filter((h) => h && h !== "none"));
  if (active.size === 0) return { scoreBonus: 0, notes: [], cautions: [] };

  let bonus = 0;
  const notes: string[] = [];
  const cautions: string[] = [];
  const n = recipe.nutrition;
  const ings = new Set(recipe.ingredients.map((i) => i.canonicalName.toLowerCase()));

  if (active.has("diabetes") || active.has("prediabetes")) {
    if (n.sugar <= 8 && n.fiber >= 5) {
      bonus += 0.15;
      notes.push(`Blood-sugar friendly profile (~${n.sugar}g sugar, ~${n.fiber}g fiber)`);
    } else if (n.carbs > 55 || n.sugar > 14) {
      bonus -= 0.15;
      cautions.push(`Higher carb/sugar load (~${n.carbs}g carbs, ~${n.sugar}g sugar)`);
    }
  }

  if (active.has("hypertension") || active.has("heart_health")) {
    const sodium = n.sodium ?? 420;
    if (sodium <= 480) {
      bonus += 0.1;
      notes.push(`Moderate estimated sodium (~${sodium} mg)`);
    } else if (sodium > 750) {
      bonus -= 0.15;
      cautions.push(`Higher estimated sodium (~${sodium} mg)`);
    }
  }

  if (active.has("high_cholesterol") || active.has("fatty_liver")) {
    if (n.fat <= 14 && n.fiber >= 5) {
      bonus += 0.1;
      notes.push("Balanced fat and fiber profile");
    } else if (n.fat > 24) {
      bonus -= 0.12;
      cautions.push(`Higher fat content (${n.fat}g/serving)`);
    }
  }

  if (active.has("gerd")) {
    if (recipe.spiceLevel <= 1) {
      bonus += 0.12;
      notes.push("Mild spice level (gentler for acid reflux)");
    } else if (recipe.spiceLevel >= 3) {
      bonus -= 0.2;
      cautions.push("Spicy preparation — consider reducing chili for GERD comfort");
    }
  }

  if (active.has("iron_deficiency")) {
    const ironRich = ["spinach", "lentil", "chickpea", "ragi", "kidney beans", "black beans", "egg", "tofu", "peas"];
    const found = ironRich.filter((item) => ings.has(item));
    if (found.length > 0) {
      bonus += 0.12;
      notes.push(`Contains iron-rich ingredients (${found.slice(0, 2).join(", ")})`);
    }
  }

  if (active.has("pcos")) {
    if (n.protein >= 14 && n.fiber >= 5 && n.sugar <= 10) {
      bonus += 0.12;
      notes.push("Protein & fiber balanced for steady energy");
    }
  }

  return { scoreBonus: bonus, notes, cautions };
}

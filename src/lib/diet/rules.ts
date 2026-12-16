import {
  type DietProfile,
  type NutritionInfo,
} from "@/types";
import { canonicalizeIngredientName } from "@/lib/ingredients/normalize";

/* ------------------------------------------------------------------ */
/* Definitions                                                         */
/* ------------------------------------------------------------------ */

export interface DietTypeDefinition {
  id: string;
  label: string;
  description: string;
}

export const DIET_TYPES: DietTypeDefinition[] = [
  { id: "none", label: "No restriction", description: "No dietary restrictions" },
  { id: "vegetarian", label: "Vegetarian", description: "No meat, fish, or poultry (eggs & dairy allowed)" },
  { id: "vegan", label: "Vegan", description: "No animal products at all — eggs, dairy, honey excluded" },
  { id: "eggetarian", label: "Eggetarian", description: "No meat/fish, eggs allowed" },
  { id: "pescatarian", label: "Pescatarian", description: "Fish & seafood allowed, no land animals" },
  { id: "jain", label: "Jain", description: "No onion, garlic, or root vegetables" },
  { id: "non_vegetarian", label: "Non-vegetarian", description: "No diet restriction" },
];

export interface NutritionGoalDefinition {
  id: string;
  label: string;
  description: string;
}

export const NUTRITION_GOALS: NutritionGoalDefinition[] = [
  { id: "high_protein", label: "High Protein", description: "≥ 25g protein per serving" },
  { id: "muscle_building", label: "Muscle Building", description: "≥ 30g protein + balanced calories" },
  { id: "weight_loss", label: "Weight Loss", description: "Moderate calorie density, filling volume" },
  { id: "low_calorie", label: "Low Calorie", description: "≤ 350 kcal per serving" },
  { id: "low_carb", label: "Low Carbohydrate", description: "≤ 25g carbs per serving" },
  { id: "low_fat", label: "Low Fat", description: "≤ 12g fat per serving" },
  { id: "low_sugar", label: "Low Sugar", description: "≤ 10g sugar per serving" },
];

export interface SpecializedDietDefinition {
  id: string;
  label: string;
  description: string;
}

export const SPECIALIZED_DIETS: SpecializedDietDefinition[] = [
  { id: "keto", label: "Keto", description: "Very low carb (≤ 20g net carbs), high fat" },
  { id: "mediterranean", label: "Mediterranean", description: "Whole grains, healthy fats, produce, seafood" },
  { id: "gluten_free", label: "Gluten-Free", description: "No gluten-containing grains or products" },
  { id: "dairy_free", label: "Dairy-Free", description: "No milk, cheese, cream, yogurt, butter" },
];

export interface AdditionalPreferenceDefinition {
  id: string;
  label: string;
  description: string;
}

export const ADDITIONAL_PREFERENCES: AdditionalPreferenceDefinition[] = [
  { id: "budget_friendly", label: "Budget-Friendly", description: "Uses mostly common, pantry staples" },
  { id: "quick_meals", label: "Quick Meals", description: "Ready under 20 minutes" },
];

export const ALL_DIET_TYPE_IDS = DIET_TYPES.filter((d) => d.id !== "non_vegetarian").map((d) => d.id);

/* ------------------------------------------------------------------ */
/* Prohibited ingredients per diet                                     */
/* ------------------------------------------------------------------ */

export const MEAT_POULTRY = [
  "chicken", "beef", "mutton", "pork", "bacon", "ham", "sausage", "lamb",
  "turkey", "duck", "duck liver",
];

export const SEAFOOD = [
  "fish", "shrimp", "salmon", "tuna", "crab", "lobster", "shellfish", "squid", "prawns",
];

export const ANIMAL_PROHIBITED_FOR_VEGAN = [
  ...MEAT_POULTRY,
  ...SEAFOOD,
  "egg",
  "milk",
  "cheese",
  "cream",
  "yogurt",
  "butter",
  "paneer",
  "feta",
  "parmesan",
  "sour cream",
  "buttermilk",
  "ghee",
  "honey",
  "lard",
  "gelatin",
  "whey",
  "whey",
];

export const ANIMAL_PROHIBITED_FOR_VEGETARIAN = [
  ...MEAT_POULTRY,
  ...SEAFOOD,
  "pork",
];

export const ANIMAL_PROHIBITED_FOR_PESCATARIAN = [
  ...MEAT_POULTRY,
];

export const JAIN_PROHIBITED = [
  "onion",
  "garlic",
  "potato",
  "carrot",
  "radish",
  "parsnip",
  "beet",
  "sweet potato",
];

export const GLUTEN_PROHIBITED = [
  "wheat",
  "bread",
  "pasta",
  "flour",
  "tortilla",
  "pita",
  "noodles",
  "semolina",
  "barley",
  "rye",
  "oats",
  "breadcrumbs",
];

export const DAIRY_PROHIBITED = [
  "milk",
  "cheese",
  "cream",
  "yogurt",
  "butter",
  "paneer",
  "feta",
  "parmesan",
  "sour cream",
  "buttermilk",
  "ghee",
  "whey",
  "kefir",
  "cream cheese",
];

/* ------------------------------------------------------------------ */
/* Recipe-like input                                                   */
/* ------------------------------------------------------------------ */

export interface DietEvaluableRecipe {
  dietaryTags: string[];
  allergens: string[];
  ingredients: Array<{ canonicalName: string; optional: boolean }>;
  nutrition: NutritionInfo;
  totalTime: number;
}

export interface DietViolation {
  rule: string;
  message: string;
  severity: "hard";
}

export interface DietEvaluation {
  passed: boolean;
  violations: DietViolation[]; // hard constraint violations
  satisfied: string[]; // soft goals satisfied
  partial: string[]; // partially satisfied goals
  unsatisfied: string[]; // failed soft goals
}

function allergenList(allergens: string[], allergySet: Set<string>): string[] {
  const out: string[] = [];
  for (const a of allergens) {
    const canonical = canonicalizeIngredientName(a) || a.toLowerCase().trim();
    if (allergySet.has(canonical) || allergySet.has(a.toLowerCase().trim())) {
      out.push(canonical);
    }
  }
  return [...new Set(out)];
}

export interface AllergyInput {
  allergies: string[];
  dislikedIngredients: string[];
}

export function evaluateDietConstraints(
  recipe: DietEvaluableRecipe,
  profile: DietProfile,
  allergyInput: AllergyInput,
): DietEvaluation {
  const violations: DietViolation[] = [];

  const tags = new Set(recipe.dietaryTags.map((t) => t.toLowerCase()));
  const required = recipe.ingredients.filter((i) => !i.optional);
  const allIngs = recipe.ingredients.map((i) =>
    canonicalizeIngredientName(i.canonicalName) || i.canonicalName.toLowerCase(),
  );

  const allergySet = new Set(
    (allergyInput.allergies ?? [])
      .map((a) => canonicalizeIngredientName(a) || a.toLowerCase().trim())
      .filter(Boolean),
  );
  const dislikedSet = new Set(
    (allergyInput.dislikedIngredients ?? [])
      .map((d) => canonicalizeIngredientName(d) || d.toLowerCase().trim())
      .filter(Boolean),
  );

  // 1. Allergens — hard constraint
  const allergenHits = allergenList(recipe.allergens, allergySet);
  for (const hit of allergenHits) {
    violations.push({ rule: "allergen", message: `Contains allergen: ${hit}`, severity: "hard" });
  }
  for (const ing of allIngs) {
    if (allergySet.has(ing)) {
      const already = violations.some((v) => v.message.toLowerCase().includes(ing));
      if (!already) {
        violations.push({
          rule: "allergen",
          message: `Ingredient matches allergy: ${ing}`,
          severity: "hard",
        });
      }
    }
  }

  // 2. Disliked ingredients — hard constraint (user-declared)
  for (const ing of required) {
    const canonical = canonicalizeIngredientName(ing.canonicalName) || ing.canonicalName.toLowerCase();
    if (dislikedSet.has(canonical)) {
      violations.push({
        rule: "disliked",
        message: `Contains disliked ingredient: ${canonical}`,
        severity: "hard",
      });
    }
  }

  // 3. Diet type restrictions (hard)
  const selectedTypes = (profile.dietaryTypes ?? []).filter((t) => t !== "none");
  const veganSelected = selectedTypes.includes("vegan");
  const vegetarianSelected = selectedTypes.includes("vegetarian") || selectedTypes.includes("eggetarian");
  const pescatarianSelected = selectedTypes.includes("pescatarian");
  const jainSelected = selectedTypes.includes("jain");

  for (const ing of required) {
    const canonical = canonicalizeIngredientName(ing.canonicalName) || ing.canonicalName.toLowerCase();

    if (veganSelected) {
      if (ANIMAL_PROHIBITED_FOR_VEGAN.includes(canonical)) {
        violations.push({
          rule: "vegan",
          message: `Vegan restriction: ${canonical} is excluded`,
          severity: "hard",
        });
      }
    }

    if (vegetarianSelected && !veganSelected) {
      if (ANIMAL_PROHIBITED_FOR_VEGETARIAN.includes(canonical)) {
        violations.push({
          rule: "vegetarian",
          message: `Vegetarian restriction: ${canonical} is excluded`,
          severity: "hard",
        });
      }
    }

    if (pescatarianSelected && !veganSelected && !vegetarianSelected) {
      if (ANIMAL_PROHIBITED_FOR_PESCATARIAN.includes(canonical)) {
        violations.push({
          rule: "pescatarian",
          message: `Pescatarian restriction: ${canonical} is excluded`,
          severity: "hard",
        });
      }
    }

    if (jainSelected) {
      if (JAIN_PROHIBITED.includes(canonical)) {
        violations.push({
          rule: "jain",
          message: `Jain restriction: ${canonical} is excluded`,
          severity: "hard",
        });
      }
    }
  }

  // 4. Specialized diets (hard)
  const specialized = new Set(profile.specialized ?? []);

  if (specialized.has("gluten_free")) {
    for (const ing of required) {
      const canonical = canonicalizeIngredientName(ing.canonicalName) || ing.canonicalName.toLowerCase();
      if (GLUTEN_PROHIBITED.includes(canonical)) {
        violations.push({
          rule: "gluten_free",
          message: `Gluten-free restriction: ${canonical} is excluded`,
          severity: "hard",
        });
      }
    }
    if (tags.has("wheat") || tags.has("gluten")) {
      violations.push({
        rule: "gluten_free",
        message: "Recipe is tagged as gluten-containing",
        severity: "hard",
      });
    }
  }

  if (specialized.has("dairy_free")) {
    for (const ing of required) {
      const canonical = canonicalizeIngredientName(ing.canonicalName) || ing.canonicalName.toLowerCase();
      if (DAIRY_PROHIBITED.includes(canonical)) {
        violations.push({
          rule: "dairy_free",
          message: `Dairy-free restriction: ${canonical} is excluded`,
          severity: "hard",
        });
      }
    }
    if (tags.has("dairy") || tags.has("dairy-containing")) {
      violations.push({
        rule: "dairy_free",
        message: "Recipe contains dairy",
        severity: "hard",
      });
    }
  }

  if (specialized.has("keto")) {
    if (recipe.nutrition.carbs > 20) {
      violations.push({
        rule: "keto",
        message: `Keto restriction: ${recipe.nutrition.carbs}g carbs (≤ 20g)`,
        severity: "hard",
      });
    }
  }

  // 5. Consistency: vegan recipes should not be categorized as non-vegetarian
  if (veganSelected && tags.has("non-vegetarian")) {
    violations.push({
      rule: "vegan",
      message: "Recipe is tagged non-vegetarian",
      severity: "hard",
    });
  }

  // Hard constraint warnings for vegan/veg consistency: avoid double-count
  const dedup = new Map<string, DietViolation>();
  for (const v of violations) {
    const key = `${v.rule}:${v.message.split(":")[1] ?? v.rule}`;
    if (!dedup.has(key)) dedup.set(key, v);
  }
  const dedupViolations = [...dedup.values()];

  // 6. Soft goals — evaluated separately (not violations)
  const { satisfied, partial, unsatisfied } = evaluateNutritionGoals(recipe, profile);

  return {
    passed: dedupViolations.length === 0,
    violations: dedupViolations,
    satisfied,
    partial,
    unsatisfied,
  };
}

/* ------------------------------------------------------------------ */
/* Nutrition goals (soft)                                              */
/* ------------------------------------------------------------------ */

export function evaluateNutritionGoals(
  recipe: Pick<DietEvaluableRecipe, "nutrition" | "totalTime" | "dietaryTags">,
  profile: DietProfile,
): { satisfied: string[]; partial: string[]; unsatisfied: string[] } {
  const n = recipe.nutrition;
  const tags = new Set(recipe.dietaryTags.map((t) => t.toLowerCase()));
  const satisfied: string[] = [];
  const partial: string[] = [];
  const unsatisfied: string[] = [];

  const goals = new Set(profile.nutritionGoals ?? []);

  if (goals.has("high_protein")) {
    if (n.protein >= 25 || tags.has("high-protein")) satisfied.push("high protein");
    else if (n.protein >= 18) partial.push("high protein");
    else unsatisfied.push("high protein");
  }

  if (goals.has("muscle_building")) {
    if (n.protein >= 30 && n.calories >= 300) satisfied.push("muscle building");
    else if (n.protein >= 25) partial.push("muscle building");
    else unsatisfied.push("muscle building");
  }

  if (goals.has("weight_loss")) {
    const filling = n.fiber >= 4 || tags.has("high-protein") || tags.has("gluten-free");
    if (n.calories <= 400 && filling) satisfied.push("weight loss");
    else if (n.calories <= 550) partial.push("weight loss");
    else unsatisfied.push("weight loss");
  }

  if (goals.has("low_calorie")) {
    if (n.calories <= 350) satisfied.push("low calorie");
    else if (n.calories <= 450) partial.push("low calorie");
    else unsatisfied.push("low calorie");
  }

  if (goals.has("low_carb")) {
    if (n.carbs <= 25 || tags.has("low-carb")) satisfied.push("low carb");
    else if (n.carbs <= 45) partial.push("low carb");
    else unsatisfied.push("low carb");
  }

  if (goals.has("low_fat")) {
    if (n.fat <= 12 || tags.has("low-fat")) satisfied.push("low fat");
    else if (n.fat <= 22) partial.push("low fat");
    else unsatisfied.push("low fat");
  }

  if (goals.has("low_sugar")) {
    if (n.sugar <= 10 || tags.has("low-sugar")) satisfied.push("low sugar");
    else if (n.sugar <= 20) partial.push("low sugar");
    else unsatisfied.push("low sugar");
  }

  return { satisfied, partial, unsatisfied };
}

/* ------------------------------------------------------------------ */
/* Specialized diet soft evaluation                                    */
/* ------------------------------------------------------------------ */

export function specializedDietNotes(
  recipe: Pick<DietEvaluableRecipe, "nutrition" | "dietaryTags" | "ingredients" | "totalTime">,
  profile: DietProfile,
): { satisfied: string[]; notes: string[] } {
  const satisfied: string[] = [];
  const notes: string[] = [];
  const specialized = new Set(profile.specialized ?? []);
  const tags = new Set(recipe.dietaryTags.map((t) => t.toLowerCase()));
  const ingredients = recipe.ingredients.map((i) =>
    canonicalizeIngredientName(i.canonicalName) || i.canonicalName.toLowerCase(),
  );
  const n = recipe.nutrition;

  if (specialized.has("mediterranean")) {
    const hasOliveOil = ingredients.includes("olive oil") || tags.has("mediterranean");
    const vegHeavy = ingredients.filter((i) =>
      ["tomato", "onion", "spinach", "cucumber", "broccoli", "lemon", "avocado", "peas", "corn", "mushroom"].includes(i),
    ).length >= 2;
    const proteinLight = n.protein >= 10 || tags.has("high-protein");
    if (hasOliveOil && (vegHeavy || proteinLight)) {
      satisfied.push("mediterranean");
      notes.push("Mediterranean profile: healthy fats + produce");
    } else if (vegHeavy) {
      notes.push("Mediterranean-leaning: produce-forward");
    }
  }

  if (specialized.has("keto")) {
    if (n.carbs <= 20) {
      satisfied.push("keto");
      notes.push(`Keto: ${n.carbs}g carbs (≤ 20g)`);
    }
  }

  const additional = new Set(profile.additional ?? []);
  if (additional.has("quick_meals") && recipe.totalTime <= 20) {
    satisfied.push("quick meal");
    notes.push(`Quick meal: ready in ${recipe.totalTime} min`);
  }

  return { satisfied, notes };
}

/* ------------------------------------------------------------------ */
/* Soft diet suitability score (0..1)                                  */
/* ------------------------------------------------------------------ */

export function calculateDietSuitabilityScore(
  recipe: Pick<DietEvaluableRecipe, "nutrition" | "totalTime" | "dietaryTags" | "ingredients" | "allergens">,
  profile: DietProfile,
): { score: number; why: string[] } {
  // Only scores without hard violations; caller must filter
  const why: string[] = [];
  let points = 0;
  let total = 0;

  // Goals
  const goals = new Set(profile.nutritionGoals ?? []);
  const { satisfied, partial } = evaluateNutritionGoals(recipe, profile);
  for (const g of goals) total += 1;
  points += satisfied.length;
  points += partial.length * 0.5;
  for (const s of satisfied) why.push(`Meets ${s} goal`);
  for (const p of partial) why.push(`Partially meets ${p} goal`);

  // Specialized
  const spec = new Set(profile.specialized ?? []);
  for (const s of spec) if (s !== "gluten_free" && s !== "dairy_free" && s !== "keto") total += 1;
  if (spec.has("keto")) {
    // keto satisfied automatically if recipe passed (carbs ≤ 20g)
    points += 1;
    why.push("Keto-compatible carbs");
  }
  if (spec.has("mediterranean")) {
    const { satisfied: specSatisfied } = specializedDietNotes(recipe, profile);
    if (specSatisfied.includes("mediterranean")) {
      points += 1;
      why.push("Mediterranean profile (healthy fats + produce)");
    }
  }

  // Additional
  const additional = new Set(profile.additional ?? []);
  if (additional.has("quick_meals")) {
    total += 1;
    if (recipe.totalTime <= 20) {
      points += 1;
      why.push(`Quick meal in ${recipe.totalTime} min`);
    } else {
      why.push(`Above 20-minute quick-meal target (${recipe.totalTime} min)`);
    }
  }
  if (additional.has("budget_friendly")) {
    total += 1;
    const pantryStapleCount = recipe.ingredients.filter((i) =>
      ["egg", "tomato", "onion", "cheese", "bread", "rice", "pasta", "potato", "milk", "oil", "garlic", "spinach", "carrot"].includes(
        canonicalizeIngredientName(i.canonicalName) || "",
      ),
    ).length;
    const ratio = pantryStapleCount / Math.max(recipe.ingredients.length, 1);
    if (ratio >= 0.6) {
      points += 1;
      why.push("Budget-friendly: mostly common pantry staples");
    } else if (ratio >= 0.4) {
      points += 0.5;
      why.push("Mixed budget-friendly ingredients");
    }
  }

  // Diet types satisfied (hard ones) — small soft boost for clean compliance
  const selectedTypes = new Set((profile.dietaryTypes ?? []).filter((t) => t !== "none" && t !== "non_vegetarian"));
  if (selectedTypes.size > 0) {
    points += 0.5; // clean compliance bonus
    for (const t of selectedTypes) why.push(`Fits ${t.replace("_", " ")}`);
  }

  const score = total > 0 ? Math.min(1, points / total) : 0.7;
  return { score, why };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export function buildDietSummary(profile: DietProfile): string[] {
  const out: string[] = [];
  const types = (profile.dietaryTypes ?? []).filter((t) => t !== "none");
  if (types.length > 0 && types.length < DIET_TYPES.length) {
    for (const t of types) {
      const def = DIET_TYPES.find((d) => d.id === t);
      if (def) out.push(def.label);
    }
  }
  for (const g of profile.nutritionGoals ?? []) {
    const def = NUTRITION_GOALS.find((d) => d.id === g);
    if (def) out.push(def.label);
  }
  for (const s of profile.specialized ?? []) {
    const def = SPECIALIZED_DIETS.find((d) => d.id === s);
    if (def) out.push(def.label);
  }
  for (const a of profile.additional ?? []) {
    const def = ADDITIONAL_PREFERENCES.find((d) => d.id === a);
    if (def) out.push(def.label);
  }
  return out;
}

export function serializeDietProfile(profile: DietProfile): string {
  const all = buildDietSummary(profile);
  return all.length > 0 ? all.join(" · ") : "No restrictions";
}

/** Adds/removes a diet selection while keeping "none" exclusive. Shared by every diet picker. */
export function toggleDietSelection(current: string[], id: string): string[] {
  if (id === "none") return ["none"];
  const base = current.filter((x) => x !== "none" && x !== id);
  if (current.includes(id)) return base.length ? base : ["none"];
  return [...base, id];
}

export function normalizeProfile(input: Partial<DietProfile> | null | undefined): DietProfile {
  return {
    dietaryTypes: Array.isArray(input?.dietaryTypes) ? input.dietaryTypes : ["none"],
    nutritionGoals: Array.isArray(input?.nutritionGoals) ? input.nutritionGoals : [],
    specialized: Array.isArray(input?.specialized) ? input.specialized : [],
    additional: Array.isArray(input?.additional) ? input.additional : [],
  };
}

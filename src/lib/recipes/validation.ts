import { canonicalizeIngredientName } from "@/lib/ingredients/normalize";

/**
 * Recipe integrity validation.
 *
 * Runs **before** a recipe is displayed or persisted. Detects:
 *   - main ingredients missing from the instructions
 *   - unexpected main ingredients appearing in the instructions
 *     (the "chicken instruction on a spinach/egg recipe" class of bug)
 *   - conflicting / contradictory cooking methods
 *   - implausible ingredient quantities
 *   - missing essential fields (name, ingredients, steps, etc.)
 *   - dietary / allergen contradictions
 *   - implausible cooking-time-vs-step-count ratios
 *
 * Structural — not keyword-only. Uses per-recipe ingredient sets and known
 * cooking-method profiles rather than naive string matching.
 */

export interface ValidationIssue {
  kind:
    | "missing_field"
    | "missing_instruction_ingredient"
    | "unexpected_instruction_ingredient"
    | "conflicting_method"
    | "contradictory_instruction"
    | "implausible_quantity"
    | "dietary_violation"
    | "allergen_violation"
    | "timing_implausible"
    | "instruction_depth";
  severity: "error" | "warning";
  message: string;
  stepIndex?: number;
}

export interface ValidatableRecipe {
  name: string;
  description?: string | null;
  cuisine?: string | null;
  region?: string | null;
  mealType?: string | null;
  totalTime?: number;
  servings?: number;
  dietaryTags?: string[];
  allergens?: string[];
  equipment?: string[];
  ingredients: Array<{
    name: string;
    canonicalName: string;
    quantity: number;
    unit: string;
    optional?: boolean;
  }>;
  instructions: string[];
  nutrition?: {
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    sodium?: number;
  } | null;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  errorCount: number;
  warningCount: number;
}

/** Seasonings / oils / garnish — never "major" for instruction coverage checks. */
const MINOR_INGREDIENTS = new Set([
  "salt", "oil", "water", "sugar", "spices", "black pepper", "turmeric",
  "cumin", "garam masala", "mustard seeds", "chili flakes", "chili", "chili powder",
  "vanilla", "pepper", "cilantro", "basil", "parsley", "oregano", "thyme",
  "lemon", "lime", "vinegar", "soy sauce", "garlic", "ginger",
  "paprika", "mustard", "saffron",
]);

function isMajorIngredient(name: string, optional?: boolean): boolean {
  if (optional) return false;
  const canonical = canonicalizeIngredientName(name) || name.toLowerCase().trim();
  return !MINOR_INGREDIENTS.has(canonical);
}

/** Cooking methods that cannot both appear for the same main protein. */
const COOKING_METHODS: Record<string, RegExp> = {
  baking: /\bbake|baked|oven roasting|oven-roast\b/i,
  grilling: /\bgrill|barbecue|bbq|char|charred\b/i,
  frying: /\bfry|fried|deep[- ]?fry|sauté|saute|sear|pan[- ]?fry\b/i,
  steaming: /\bsteam|steamed|steam[- ]?cooked\b/i,
  boiling: /\bboil|poach|simmer|blanch\b/i,
  roasting: /\broast|roasted\b/i,
  blending: /\bblend|blended|puree|purée\b/i,
};

/** Protein → allowed cooking methods (used to detect conflicting method claims). */
const PROTEIN_ALLOWED_METHODS: Record<string, string[]> = {
  egg: ["boiling", "frying", "steaming"],
  chicken: ["frying", "grilling", "baking", "boiling", "roasting", "steaming"],
  paneer: ["frying", "boiling", "steaming"],
  tofu: ["frying", "baking", "steaming", "boiling"],
  fish: ["frying", "grilling", "baking", "steaming", "boiling"],
  shrimp: ["frying", "grilling", "boiling", "steaming"],
};

/** Ingredients the recipe is allowed to reference even if not listed (optional garnish/seasoning). */
const ALLOWED_OPTIONAL_MENTIONS = new Set([
  "oil", "butter", "water", "salt", "pepper", "black pepper", "spices", "spice",
  "turmeric", "cumin", "chili", "chili flakes", "garlic", "ginger", "garam masala",
  "oregano", "parsley", "cilantro", "basil", "lemon", "lime", "vinegar",
  "coriander", "mustard", "saffron", "vanilla", "sugar", "chilli", "cloves",
  "cardamom", "cinnamon", "bay leaf", "turmeric", "coriander powder", "red chilli powder",
]);

function expectedStepCount(totalTime: number, ingredientsCount: number): { min: number; max: number } {
  if (totalTime <= 12 || ingredientsCount <= 3) return { min: 4, max: 8 };
  if (totalTime <= 25 || ingredientsCount <= 7) return { min: 6, max: 10 };
  return { min: 8, max: 15 };
}

function isValidQuantity(q: number): boolean {
  return Number.isFinite(q) && q > 0 && q <= 5000;
}

/**
 * Build a tolerant regex for a phrase like "olive oil" or "kidney beans".
 * Handles internal whitespace/punctuation and an optional plural suffix so
 * "kidney bean" and "kidney beans" both match.
 */
function buildPhrasePattern(phrase: string): RegExp {
  const escaped = phrase
    .toLowerCase()
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\\?\s+/g, "\\s+");
  return new RegExp(`\\b${escaped}s?\\b`, "i");
}

export function validateRecipeIntegrity(recipe: ValidatableRecipe): ValidationResult {
  const issues: ValidationIssue[] = [];

  // 1. Missing essential fields
  if (!recipe.name || recipe.name.trim().length < 3) {
    issues.push({ kind: "missing_field", severity: "error", message: "Recipe name is missing or too short." });
  }
  if (!recipe.ingredients || recipe.ingredients.length < 2) {
    issues.push({ kind: "missing_field", severity: "error", message: "Recipe must contain at least 2 ingredients." });
  }
  if (!recipe.instructions || recipe.instructions.length === 0) {
    issues.push({ kind: "missing_field", severity: "error", message: "Recipe has no cooking instructions." });
  }

  // 2. Instruction depth
  const stepCount = recipe.instructions?.length ?? 0;
  const totalTime = recipe.totalTime ?? 30;
  const expected = expectedStepCount(totalTime, recipe.ingredients?.length ?? 0);
  if (stepCount > 0 && stepCount < expected.min) {
    issues.push({
      kind: "instruction_depth",
      severity: "warning",
      message: `Only ${stepCount} cooking steps found; ${expected.min}-${expected.max} recommended for a ${totalTime} min recipe.`,
    });
  }

  // 3. Ingredient-set vs instruction-set consistency
  const requiredIngredients = (recipe.ingredients ?? []).filter((i) => !i.optional);
  const requiredCanonicals = requiredIngredients.map(
    (i) => canonicalizeIngredientName(i.name) || i.name.toLowerCase().trim(),
  );
  const allCanonicals = (recipe.ingredients ?? []).map(
    (i) => canonicalizeIngredientName(i.name) || i.name.toLowerCase().trim(),
  );

  const instructionText = (recipe.instructions ?? []).join(" ").toLowerCase();

  // A. Missing main ingredients not mentioned anywhere in the instructions.
  //    Only MAJOR ingredients count — optional garnishes and seasonings are
  //    never used to reject a recipe.
  for (const ing of requiredIngredients) {
    if (!isMajorIngredient(ing.name, ing.optional)) continue;
    const canonical = canonicalizeIngredientName(ing.name) || ing.name.toLowerCase().trim();
    const original = ing.name.toLowerCase().trim();
    // Match either the canonical form OR the raw ingredient name (which is
    // what the recipe actually says). Critical for multi-word names like
    // "olive oil", "kidney beans", "toor dal", or "green moong".
    const patterns = [buildPhrasePattern(canonical), buildPhrasePattern(original)];
    const mentioned = patterns.some((p) => p.test(instructionText));
    if (!mentioned) {
      issues.push({
        kind: "missing_instruction_ingredient",
        severity: "error",
        message: `Main ingredient "${ing.name}" never appears in the instructions.`,
      });
    }
  }

  // B. Unexpected main ingredients appearing in instructions but not in the recipe
  //    This is the "chicken instruction on a Spinach & Egg Curry" class of bug.
  const unexpectedProteins = [
    "chicken", "beef", "pork", "fish", "shrimp", "mutton", "salmon", "tuna",
    "prawn", "crab", "meat", "seafood",
  ];
  for (const protein of unexpectedProteins) {
    const inInstructions = new RegExp(`\\b${protein}s?\\b`, "i").test(instructionText);
    const listed = allCanonicals.some(
      (c) => c.includes(protein) || protein.includes(c),
    );
    if (inInstructions && !listed) {
      issues.push({
        kind: "unexpected_instruction_ingredient",
        severity: "error",
        message: `Instructions mention "${protein}" but the recipe does not contain it. This recipe is not ${protein}-based — the instructions must be corrected.`,
      });
    }
  }

  // C. Unexpected dairy/eggs in a recipe that claims to exclude them
  const unexpectedAnimal = ["milk", "cheese", "butter", "egg", "yogurt", "cream", "paneer"];
  const forbiddenByDiet = new Set<string>();
  if (recipe.dietaryTags?.includes("vegan")) {
    forbiddenByDiet.add("egg");
    forbiddenByDiet.add("milk");
    forbiddenByDiet.add("cheese");
    forbiddenByDiet.add("butter");
    forbiddenByDiet.add("yogurt");
    forbiddenByDiet.add("cream");
    forbiddenByDiet.add("paneer");
    forbiddenByDiet.add("honey");
    forbiddenByDiet.add("meat");
    forbiddenByDiet.add("chicken");
    forbiddenByDiet.add("fish");
    forbiddenByDiet.add("shrimp");
    forbiddenByDiet.add("beef");
    forbiddenByDiet.add("pork");
    forbiddenByDiet.add("mutton");
    forbiddenByDiet.add("salmon");
    forbiddenByDiet.add("tuna");
    forbiddenByDiet.add("seafood");
    forbiddenByDiet.add("bacon");
    forbiddenByDiet.add("ham");
    forbiddenByDiet.add("sausage");
    forbiddenByDiet.add("shrimp");
    forbiddenByDiet.add("shellfish");
    forbiddenByDiet.add("prawn");
  } else if (recipe.dietaryTags?.includes("vegetarian") && !recipe.dietaryTags?.includes("eggetarian") && !recipe.dietaryTags?.includes("non_vegetarian")) {
    forbiddenByDiet.add("meat");
    forbiddenByDiet.add("chicken");
    forbiddenByDiet.add("fish");
    forbiddenByDiet.add("shrimp");
    forbiddenByDiet.add("beef");
    forbiddenByDiet.add("pork");
    forbiddenByDiet.add("mutton");
    forbiddenByDiet.add("salmon");
    forbiddenByDiet.add("tuna");
    forbiddenByDiet.add("seafood");
    forbiddenByDiet.add("bacon");
    forbiddenByDiet.add("ham");
    forbiddenByDiet.add("sausage");
    forbiddenByDiet.add("shellfish");
    forbiddenByDiet.add("prawn");
  }
  for (const bad of forbiddenByDiet) {
    const inInstructions = new RegExp(`\\b${bad}s?\\b`, "i").test(instructionText);
    const listed = allCanonicals.some((c) => c.includes(bad));
    if (inInstructions && !listed) {
      issues.push({
        kind: "dietary_violation",
        severity: "error",
        message: `Recipe is labelled ${recipe.dietaryTags?.join("/")} but instructions reference "${bad}".`,
      });
    }
  }

  // D. Allergen consistency
  for (const allergen of recipe.allergens ?? []) {
    const inInstructions = new RegExp(`\\b${allergen}s?\\b`, "i").test(instructionText);
    const listed = allCanonicals.some(
      (c) => c.includes(allergen.toLowerCase()) || allergen.toLowerCase().includes(c),
    );
    if (inInstructions && !listed) {
      issues.push({
        kind: "allergen_violation",
        severity: "error",
        message: `Allergen "${allergen}" appears in the instructions but is not listed as an ingredient.`,
      });
    }
  }

  // 4. Conflicting cooking methods for a given protein.
  //    Sentence-scoped: a step may legitimately blend tomatoes while simmering
  //    paneer. Contradiction is only flagged when the SAME protein is described
  //    by two incompatible methods in the same sentence.
  for (const [protein, allowedMethods] of Object.entries(PROTEIN_ALLOWED_METHODS)) {
    const hasProtein = allCanonicals.includes(protein);
    if (!hasProtein) continue;
    // Split instructions into sentences and look at each one containing the protein.
    const sentences = (recipe.instructions ?? []).join(" ").split(/(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      const s = sentence.toLowerCase();
      const hasProteinInSentence = new RegExp(`\\b${protein}s?\\b`, "i").test(s);
      if (!hasProteinInSentence) continue;

      const methodsInSentence = new Set<string>();
      for (const [method, pattern] of Object.entries(COOKING_METHODS)) {
        if (pattern.test(s)) methodsInSentence.add(method);
      }

      // Contradiction: the same sentence claims two conflicting methods for this protein.
      const contradictoryPairs: Array<[string, string]> = [
        ["grilling", "boiling"],
        ["frying", "steaming"],
        ["boiling", "roasting"],
        ["steaming", "roasting"],
      ];
      for (const [a, b] of contradictoryPairs) {
        if (methodsInSentence.has(a) && methodsInSentence.has(b)) {
          issues.push({
            kind: "contradictory_instruction",
            severity: "error",
            message: `Instructions claim ${a} and ${b} for the same ${protein} in one sentence — this is contradictory.`,
          });
        }
      }

      // Warning only: a method that isn't typical for this protein.
      for (const method of methodsInSentence) {
        if (!allowedMethods.includes(method)) {
          issues.push({
            kind: "conflicting_method",
            severity: "warning",
            message: `Recipe uses ${protein} but the instructions mention ${method}, which is not a typical ${protein} method.`,
          });
        }
      }
    }
  }

  // 5. Implausible quantities
  for (const ing of recipe.ingredients ?? []) {
    if (!isValidQuantity(ing.quantity)) {
      issues.push({
        kind: "implausible_quantity",
        severity: "error",
        message: `Ingredient "${ing.name}" has implausible quantity ${ing.quantity} ${ing.unit}.`,
      });
    }
    if (!ing.unit || ing.unit.trim().length === 0) {
      issues.push({
        kind: "implausible_quantity",
        severity: "warning",
        message: `Ingredient "${ing.name}" has no measurement unit.`,
      });
    }
  }

  // 6. Timing plausibility
  if (totalTime > 0 && stepCount > 0) {
    const avgMinutesPerStep = totalTime / stepCount;
    if (avgMinutesPerStep < 0.75 && stepCount > 2) {
      issues.push({
        kind: "timing_implausible",
        severity: "warning",
        message: `Total time ${totalTime} min is implausibly short for ${stepCount} cooking steps.`,
      });
    }
    if (avgMinutesPerStep > 25 && stepCount > 2) {
      issues.push({
        kind: "timing_implausible",
        severity: "warning",
        message: `Average ${avgMinutesPerStep.toFixed(1)} min per step seems too long for ${stepCount} steps.`,
      });
    }
  }

  // 7. Nutrition sanity
  if (recipe.nutrition) {
    const n = recipe.nutrition;
    if (n.calories != null && (n.calories < 20 || n.calories > 5000)) {
      issues.push({
        kind: "implausible_quantity",
        severity: "warning",
        message: `Nutrition calories ${n.calories} is outside a plausible range (20-5000).`,
      });
    }
  }

  // 8. Empty / too-short steps
  (recipe.instructions ?? []).forEach((step, idx) => {
    if (typeof step !== "string" || step.trim().length < 10) {
      issues.push({
        kind: "instruction_depth",
        severity: "error",
        message: `Step ${idx + 1} is empty or too short to be actionable.`,
        stepIndex: idx,
      });
    }
    // Vague instruction check
    if (step && step.trim().length > 0) {
      const vague = /^(cook well|add spices|prepare the mixture|combine|stir|heat|serve)\b/i;
      if (vague.test(step.trim()) && step.trim().length < 25) {
        issues.push({
          kind: "instruction_depth",
          severity: "warning",
          message: `Step ${idx + 1} is too vague to act on.`,
          stepIndex: idx,
        });
      }
    }
  });

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  return {
    valid: errorCount === 0,
    issues,
    errorCount,
    warningCount,
  };
}

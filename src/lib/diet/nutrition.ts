import type { NutritionInfo } from "@/types";
import { canonicalizeIngredientName } from "@/lib/ingredients/normalize";

/**
 * Nutrition values shown for a seeded/generated recipe.
 * - calories/protein/carbs/fat come directly from the dataset (seed) or AI.
 * - Fiber & sugar are deterministic estimates — never claimed as measured
 *   data — and are clearly flagged as estimates in the UI.
 */
export function estimateRecipeNutrition(input: {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  ingredients: Array<{ canonicalName: string }>;
  dietaryTags: string[];
}): NutritionInfo {
  const canonical = input.ingredients.map((i) =>
    canonicalizeIngredientName(i.canonicalName) || i.canonicalName.toLowerCase(),
  );

  const tags = new Set(input.dietaryTags.map((t) => t.toLowerCase()));
  const carbs = Math.round((input.carbs ?? 0) * 10) / 10;
  const calories = Math.round(input.calories ?? 0);
  const protein = Math.round((input.protein ?? 0) * 10) / 10;
  const fat = Math.round((input.fat ?? 0) * 10) / 10;

  const produceCount = canonical.filter((c) =>
    [
      "tomato", "onion", "spinach", "cucumber", "broccoli", "lemon", "avocado",
      "peas", "corn", "mushroom", "carrot", "potato", "bell pepper", "cabbage",
      "lettuce", "zucchini", "eggplant", "green beans", "chili", "green onion",
      "ginger", "garlic", "cilantro",
    ].includes(c),
  ).length;

  const grainCount = canonical.filter((c) =>
    ["rice", "pasta", "flour", "bread", "oats", "quinoa", "tortilla", "pita", "noodles", "semolina"].includes(c),
  ).length;

  const legumeCount = canonical.filter((c) =>
    ["chickpea", "lentil", "beans", "black beans", "kidney beans", "peas"].includes(c),
  ).length;

  let fiber = 2;
  if (produceCount >= 3) fiber = 8;
  else if (produceCount >= 2) fiber = 6.5;
  else if (produceCount === 1) fiber = 4.5;
  if (legumeCount > 0) fiber += legumeCount * 3;
  if (grainCount > 0 && produceCount === 0) fiber = Math.max(fiber, 4);
  if (tags.has("vegan") || tags.has("gluten-free")) fiber = Math.max(fiber, 5.5);
  fiber = Math.round(fiber * 10) / 10;

  const hasSweet =
    tags.has("sweet") ||
    tags.has("dessert") ||
    canonical.includes("sugar") ||
    canonical.includes("honey") ||
    canonical.includes("maple syrup") ||
    canonical.includes("banana") ||
    canonical.includes("chocolate");

  const lowSugarTag = tags.has("low-sugar") || tags.has("low-carb") || tags.has("keto");
  let sugar = Math.round(carbs * 0.22 * 10) / 10;
  if (hasSweet) sugar = Math.max(sugar, 12);
  if (lowSugarTag) sugar = Math.min(sugar, 8);
  sugar = Math.min(sugar, 40);

  return {
    calories,
    protein,
    carbs,
    fat,
    fiber,
    sugar,
    estimatedFiberSugar: true,
    source: "estimate",
  };
}

import { describe, expect, it } from "vitest";
import {
  calculateIngredientCoverage,
  calculateQuantityCoverage,
  matchIngredientStatuses,
  matchRecipe,
  rankRecipes,
  type EnginePantryItem,
  type EngineRecipe,
} from "../src/lib/matching/engine";
import {
  canonicalizeIngredientName,
  parseIngredientText,
} from "../src/lib/ingredients/normalize";
import { findSubstitutions } from "../src/lib/substitutions/engine";

describe("ingredient normalization", () => {
  it("parses quantity forms", () => {
    expect(parseIngredientText("2 eggs").canonicalName).toBe("egg");
    expect(parseIngredientText("2 eggs").quantity).toBe(2);
    expect(parseIngredientText("egg x2").quantity).toBe(2);
    expect(parseIngredientText("two eggs").quantity).toBe(2);
    expect(parseIngredientText("200 g cheese").canonicalName).toBe("cheese");
    expect(parseIngredientText("200 g cheese").quantity).toBe(200);
    expect(parseIngredientText("200 g cheese").unit).toBe("g");
  });

  it("normalizes synonyms", () => {
    expect(canonicalizeIngredientName("tomatoes")).toBe("tomato");
    expect(canonicalizeIngredientName("capsicum")).toBe("bell pepper");
    expect(canonicalizeIngredientName("scallion")).toBe("green onion");
    expect(canonicalizeIngredientName("eggs")).toBe("egg");
  });
});

describe("quantity matching", () => {
  it("detects full and partial quantities", () => {
    const full = calculateQuantityCoverage(3, "count", 3, "count");
    expect(full.ratio).toBe(1);

    const partial = calculateQuantityCoverage(3, "count", 1, "count");
    expect(partial.ratio).toBeCloseTo(1 / 3);
    expect(partial.availableInRequiredUnit).toBe(1);
  });
});

describe("recipe matching", () => {
  const recipe: EngineRecipe = {
    id: 1,
    name: "Test Omelette",
    cuisine: "american",
    mealType: "breakfast",
    difficulty: "easy",
    totalTime: 15,
    dietaryTags: ["vegetarian", "contains-egg"],
    allergens: ["egg"],
    equipment: ["stove"],
    ingredients: [
      { canonicalName: "egg", name: "egg", quantity: 2, unit: "count", optional: false },
      { canonicalName: "tomato", name: "tomato", quantity: 1, unit: "count", optional: false },
      { canonicalName: "cheese", name: "cheese", quantity: 40, unit: "g", optional: false },
    ],
  };

  const fullPantry: EnginePantryItem[] = [
    { canonicalName: "egg", name: "egg", quantity: 2, unit: "count" },
    { canonicalName: "tomato", name: "tomato", quantity: 1, unit: "count" },
    { canonicalName: "cheese", name: "cheese", quantity: 100, unit: "g" },
  ];

  it("returns 100% coverage when pantry complete", () => {
    const statuses = matchIngredientStatuses(recipe.ingredients, fullPantry);
    const coverage = calculateIngredientCoverage(
      statuses.available,
      statuses.partial,
      statuses.missing,
      3,
    );
    expect(coverage).toBe(1);
    expect(statuses.missing).toHaveLength(0);

    const match = matchRecipe(recipe, fullPantry);
    expect(match?.category).toBe("ready");
    expect(match?.ingredientCoverage).toBe(1);
  });

  it("returns 75% when milk-like missing ingredient present", () => {
    const withMilk: EngineRecipe = {
      ...recipe,
      id: 2,
      ingredients: [
        ...recipe.ingredients,
        { canonicalName: "milk", name: "milk", quantity: 50, unit: "ml", optional: false },
      ],
    };
    const statuses = matchIngredientStatuses(withMilk.ingredients, fullPantry);
    expect(statuses.missing.map((m) => m.canonicalName)).toContain("milk");
    const coverage = calculateIngredientCoverage(
      statuses.available.filter((a) => !a.optional),
      statuses.partial.filter((p) => !p.optional),
      statuses.missing,
      4,
    );
    expect(coverage).toBe(0.75);

    const match = matchRecipe(withMilk, fullPantry);
    expect(match?.missingIngredients[0]?.canonicalName).toBe("milk");
    expect(match?.category).toBe("almost");
  });

  it("flags partial egg quantity", () => {
    const pantry: EnginePantryItem[] = [
      { canonicalName: "egg", name: "egg", quantity: 1, unit: "count" },
      { canonicalName: "tomato", name: "tomato", quantity: 1, unit: "count" },
      { canonicalName: "cheese", name: "cheese", quantity: 100, unit: "g" },
    ];
    const statuses = matchIngredientStatuses(recipe.ingredients, pantry);
    expect(statuses.partial[0]?.canonicalName).toBe("egg");
    expect(statuses.partial[0]?.availableQuantity).toBe(1);
  });

  it("ranks higher coverage recipes first", () => {
    const low: EngineRecipe = {
      ...recipe,
      id: 3,
      name: "Needs Milk",
      ingredients: [
        ...recipe.ingredients,
        { canonicalName: "milk", name: "milk", quantity: 100, unit: "ml", optional: false },
        { canonicalName: "butter", name: "butter", quantity: 1, unit: "tbsp", optional: false },
      ],
    };
    const ranked = rankRecipes([low, recipe], fullPantry);
    expect(ranked[0]?.recipeId).toBe(1);
    expect(ranked[0]!.score).toBeGreaterThan(ranked[1]!.score);
  });

  it("does not heavily penalize optional missing ingredients", () => {
    const withOptional: EngineRecipe = {
      ...recipe,
      id: 4,
      ingredients: [
        ...recipe.ingredients,
        {
          canonicalName: "cilantro",
          name: "cilantro",
          quantity: 1,
          unit: "tbsp",
          optional: true,
        },
      ],
    };
    const match = matchRecipe(withOptional, fullPantry);
    expect(match?.category).toBe("ready");
    expect(match?.optionalMissing.length).toBeGreaterThan(0);
  });
});

describe("substitutions", () => {
  it("returns contextual milk substitutes for pancakes", () => {
    const suggestions = findSubstitutions({
      missingIngredient: "milk",
      recipeName: "Pancakes",
      recipeDescription: "fluffy breakfast batter",
      requiredQuantity: 1,
      requiredUnit: "cup",
    });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.some((s) => s.canonicalName === "yogurt" || s.canonicalName === "buttermilk")).toBe(
      true,
    );
  });
});

import { describe, expect, it } from "vitest";
import {
  buildDietSummary,
  calculateDietSuitabilityScore,
  evaluateDietConstraints,
  evaluateNutritionGoals,
  normalizeProfile,
} from "../src/lib/diet/rules";
import { estimateRecipeNutrition } from "../src/lib/diet/nutrition";

const nutrition = (overrides: Partial<{ calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number }> = {}) => ({
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  fiber: 0,
  sugar: 0,
  ...overrides,
});

describe("diet rule evaluation", () => {
  it("blocks vegan recipe containing eggs", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["vegan"],
      nutritionGoals: [],
      specialized: [],
      additional: [],
    });
    const recipe = {
      dietaryTags: ["vegetarian", "contains-egg"],
      allergens: ["egg"],
      ingredients: [
        { canonicalName: "egg", optional: false },
        { canonicalName: "tomato", optional: false },
      ],
      nutrition: nutrition({ calories: 300, protein: 18, carbs: 10, fat: 22, fiber: 3, sugar: 3 }),
      totalTime: 15,
    };
    const result = evaluateDietConstraints(recipe, profile, { allergies: [], dislikedIngredients: [] });
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.rule === "vegan")).toBe(true);
  });

  it("blocks pescatarian recipe containing meat", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["pescatarian"],
      nutritionGoals: [],
      specialized: [],
      additional: [],
    });
    const recipe = {
      dietaryTags: ["non-vegetarian"],
      allergens: [],
      ingredients: [{ canonicalName: "chicken", optional: false }],
      nutrition: nutrition({ calories: 450, protein: 34, carbs: 8, fat: 28, fiber: 2, sugar: 1 }),
      totalTime: 30,
    };
    const result = evaluateDietConstraints(recipe, profile, { allergies: [], dislikedIngredients: [] });
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.rule === "pescatarian")).toBe(true);
  });

  it("blocks jain recipe containing onion", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["jain"],
      nutritionGoals: [],
      specialized: [],
      additional: [],
    });
    const recipe = {
      dietaryTags: ["vegetarian"],
      allergens: [],
      ingredients: [
        { canonicalName: "onion", optional: false },
        { canonicalName: "tomato", optional: false },
      ],
      nutrition: nutrition({ calories: 180, protein: 4, carbs: 18, fat: 10, fiber: 4, sugar: 3 }),
      totalTime: 25,
    };
    const result = evaluateDietConstraints(recipe, profile, { allergies: [], dislikedIngredients: [] });
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.rule === "jain")).toBe(true);
  });

  it("blocks gluten-free recipe containing bread", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["none"],
      nutritionGoals: [],
      specialized: ["gluten_free"],
      additional: [],
    });
    const recipe = {
      dietaryTags: ["vegetarian"],
      allergens: ["gluten"],
      ingredients: [{ canonicalName: "bread", optional: false }],
      nutrition: nutrition({ calories: 350, protein: 14, carbs: 30, fat: 20, fiber: 3, sugar: 3 }),
      totalTime: 10,
    };
    const result = evaluateDietConstraints(recipe, profile, { allergies: [], dislikedIngredients: [] });
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.rule === "gluten_free")).toBe(true);
  });

  it("blocks dairy-free recipe containing cheese", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["none"],
      nutritionGoals: [],
      specialized: ["dairy_free"],
      additional: [],
    });
    const recipe = {
      dietaryTags: ["vegetarian"],
      allergens: ["dairy"],
      ingredients: [{ canonicalName: "cheese", optional: false }],
      nutrition: nutrition({ calories: 350, protein: 14, carbs: 28, fat: 20, fiber: 3, sugar: 3 }),
      totalTime: 10,
    };
    const result = evaluateDietConstraints(recipe, profile, { allergies: [], dislikedIngredients: [] });
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.rule === "dairy_free")).toBe(true);
  });

  it("blocks keto recipe with too many carbs", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["none"],
      nutritionGoals: [],
      specialized: ["keto"],
      additional: [],
    });
    const recipe = {
      dietaryTags: ["vegetarian"],
      allergens: [],
      ingredients: [{ canonicalName: "pasta", optional: false }],
      nutrition: nutrition({ calories: 450, protein: 12, carbs: 60, fat: 12, fiber: 3, sugar: 2 }),
      totalTime: 20,
    };
    const result = evaluateDietConstraints(recipe, profile, { allergies: [], dislikedIngredients: [] });
    expect(result.passed).toBe(false);
    expect(result.violations.some((v) => v.rule === "keto")).toBe(true);
  });

  it("respects allergen hard constraint", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["none"],
      nutritionGoals: [],
      specialized: [],
      additional: [],
    });
    const recipe = {
      dietaryTags: ["vegetarian"],
      allergens: ["peanut"],
      ingredients: [{ canonicalName: "peanut", optional: false }],
      nutrition: nutrition({ calories: 300, protein: 8, carbs: 12, fat: 12, fiber: 4, sugar: 2 }),
      totalTime: 25,
    };
    const result = evaluateDietConstraints(recipe, profile, { allergies: ["peanut"], dislikedIngredients: [] });
    expect(result.passed).toBe(false);
  });

  it("respects disliked ingredients as hard", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["none"],
      nutritionGoals: [],
      specialized: [],
      additional: [],
    });
    const recipe = {
      dietaryTags: ["vegetarian"],
      allergens: [],
      ingredients: [{ canonicalName: "mushroom", optional: false }],
      nutrition: nutrition({ calories: 180, protein: 5, carbs: 10, fat: 10, fiber: 5, sugar: 2 }),
      totalTime: 15,
    };
    const result = evaluateDietConstraints(recipe, profile, { allergies: [], dislikedIngredients: ["mushroom"] });
    expect(result.passed).toBe(false);
  });
});

describe("nutrition goal scoring", () => {
  it("marks high protein satisfied when >= 25g", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["none"],
      nutritionGoals: ["high_protein"],
      specialized: [],
      additional: [],
    });
    const recipe = {
      nutrition: nutrition({ calories: 400, protein: 32, carbs: 12, fat: 22, fiber: 3, sugar: 2 }),
      totalTime: 20,
      dietaryTags: ["high-protein"],
    };
    const { satisfied } = evaluateNutritionGoals(recipe, profile);
    expect(satisfied).toContain("high protein");
  });

  it("marks low calorie satisfied when <= 350", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["none"],
      nutritionGoals: ["low_calorie"],
      specialized: [],
      additional: [],
    });
    const recipe = {
      nutrition: nutrition({ calories: 320, protein: 18, carbs: 24, fat: 16, fiber: 4, sugar: 3 }),
      totalTime: 20,
      dietaryTags: ["low-calorie"],
    };
    const { satisfied } = evaluateNutritionGoals(recipe, profile);
    expect(satisfied).toContain("low calorie");
  });

  it("computes suitability score and why-list", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["vegetarian"],
      nutritionGoals: ["high_protein"],
      specialized: ["gluten_free"],
      additional: ["quick_meals"],
    });
    const recipe = {
      nutrition: nutrition({ calories: 300, protein: 28, carbs: 18, fat: 14, fiber: 6, sugar: 4 }),
      totalTime: 12,
      dietaryTags: ["vegetarian", "high-protein", "gluten-free"],
      ingredients: [
        { canonicalName: "potato", optional: false },
        { canonicalName: "egg", optional: false },
      ],
      allergens: [],
    };
    const result = calculateDietSuitabilityScore(recipe, profile);
    expect(result.score).toBeGreaterThan(0);
    expect(result.why.length).toBeGreaterThan(0);
  });
});

describe("nutrition estimation", () => {
  it("estimates fiber and sugar deterministically", () => {
    const est = estimateRecipeNutrition({
      calories: 280,
      protein: 14,
      carbs: 36,
      fat: 8,
      ingredients: [{ canonicalName: "chickpea" }, { canonicalName: "tomato" }, { canonicalName: "onion" }],
      dietaryTags: ["vegan", "high-protein"],
    });
    expect(est.fiber).toBeGreaterThan(4);
    expect(est.sugar).toBeGreaterThan(0);
    expect(est.estimatedFiberSugar).toBe(true);
  });

  it("handles meat-heavy recipes with low fiber", () => {
    const est = estimateRecipeNutrition({
      calories: 380,
      protein: 32,
      carbs: 18,
      fat: 18,
      ingredients: [{ canonicalName: "chicken" }, { canonicalName: "soy sauce" }],
      dietaryTags: ["non-vegetarian", "high-protein"],
    });
    expect(est.fiber).toBeLessThanOrEqual(4);
  });
});

describe("summary builder", () => {
  it("builds readable summary", () => {
    const profile = normalizeProfile({
      dietaryTypes: ["vegan"],
      nutritionGoals: ["high_protein"],
      specialized: ["gluten_free"],
      additional: ["quick_meals"],
    });
    const summary = buildDietSummary(profile);
    expect(summary).toContain("Vegan");
    expect(summary).toContain("High Protein");
    expect(summary).toContain("Gluten-Free");
    expect(summary).toContain("Quick Meals");
  });
});

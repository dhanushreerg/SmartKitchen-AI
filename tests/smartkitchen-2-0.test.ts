import { describe, expect, it } from "vitest";
import {
  detectPreferenceConflicts,
  evaluateHealthSuitability,
} from "../src/lib/diet/health-rules";
import {
  buildKitchenIntelligenceReport,
  getUnitFamily,
} from "../src/lib/intelligence/engine";
import { generateWeeklyMealPlan } from "../src/lib/meal-plan/planner";
import {
  calculateBmr,
  calculateNutritionBlueprint,
  calculateTdee,
} from "../src/lib/nutrition/calculator";
import { INDIAN_REGIONAL_RECIPES } from "../src/lib/recipes/indian-regional-seed";
import { RECIPE_IMAGE_PLACEHOLDER, resolveRecipeImage } from "../src/lib/recipes/images";
import type { RecipeWithDetails } from "../src/types";

function toDetails(r: (typeof INDIAN_REGIONAL_RECIPES)[number], id: number): RecipeWithDetails {
  return {
    id,
    name: r.name,
    description: r.description,
    cuisine: r.cuisine,
    region: r.region,
    mealType: r.mealType,
    difficulty: r.difficulty,
    preparationTime: r.preparationTime,
    cookingTime: r.cookingTime,
    totalTime: r.totalTime,
    servings: r.servings,
    dietaryTags: r.dietaryTags,
    allergens: r.allergens,
    equipment: r.equipment,
    image: r.image,
    nutrition: r.nutrition,
    estimatedCostInr: r.estimatedCostInr,
    spiceLevel: r.spiceLevel,
    isAiGenerated: false,
    popularity: 65,
    ingredients: r.ingredients.map((ing, idx) => ({
      id: idx + 1,
      name: ing.name,
      canonicalName: ing.canonicalName,
      quantity: ing.quantity,
      unit: ing.unit,
      optional: ing.optional ?? false,
    })),
    instructions: r.instructions.map((step, idx) => ({
      id: idx + 1,
      stepNumber: idx + 1,
      instruction: step,
    })),
  };
}

describe("Nutrition & Macro Calculation Engine", () => {
  it("computes Mifflin-St Jeor BMR and TDEE accurately", () => {
    const maleBmr = calculateBmr({ weightKg: 75, heightCm: 178, age: 30, sex: "male" });
    expect(maleBmr).toBe(Math.round(10 * 75 + 6.25 * 178 - 5 * 30 + 5));

    const femaleBmr = calculateBmr({ weightKg: 60, heightCm: 165, age: 28, sex: "female" });
    expect(femaleBmr).toBe(Math.round(10 * 60 + 6.25 * 165 - 5 * 28 - 161));

    const tdee = calculateTdee(maleBmr, "moderately_active");
    expect(tdee).toBe(Math.round(maleBmr * 1.55));
  });

  it("adapts protein and calories dynamically for muscle building vs weight loss", () => {
    const bulk = calculateNutritionBlueprint({
      age: 26,
      sex: "male",
      heightCm: 176,
      weightKg: 72,
      activityLevel: "very_active",
      fitnessGoal: "build_muscle",
      nutritionGoals: ["muscle_building"],
    });
    const cut = calculateNutritionBlueprint({
      age: 26,
      sex: "male",
      heightCm: 176,
      weightKg: 72,
      activityLevel: "lightly_active",
      fitnessGoal: "lose_weight",
      nutritionGoals: ["weight_loss"],
    });

    expect(bulk.dailyCalories).toBeGreaterThan(bulk.tdee);
    expect(bulk.proteinG).toBeGreaterThanOrEqual(Math.round(72 * 1.6));
    expect(cut.dailyCalories).toBeLessThan(cut.tdee);
    expect(cut.medicalDisclaimer).toContain("Mifflin-St Jeor");
  });

  it("applies safety guardrails for kidney health and avoids aggressive deficits", () => {
    const kidney = calculateNutritionBlueprint({
      age: 48,
      sex: "female",
      heightCm: 162,
      weightKg: 66,
      activityLevel: "lightly_active",
      fitnessGoal: "lose_weight",
      healthConditions: ["kidney_health"],
    });
    expect(kidney.safetyWarnings.some((w) => w.toLowerCase().includes("kidney"))).toBe(true);
    expect(kidney.tdee - kidney.dailyCalories).toBeLessThanOrEqual(250);
    // Conservative protein (not forced into high-protein 1.8g/kg)
    expect(kidney.proteinG).toBeLessThan(90);
  });

  it("respects Keto low-carb boundaries", () => {
    const keto = calculateNutritionBlueprint({
      age: 32,
      sex: "male",
      heightCm: 175,
      weightKg: 78,
      activityLevel: "moderately_active",
      fitnessGoal: "maintain_weight",
      specializedDiets: ["keto"],
    });
    expect(keto.carbsG).toBeLessThanOrEqual(35);
    expect(keto.macroPercentages.fat).toBeGreaterThan(50);
  });
});

describe("Health Considerations & Diet Conflict Detection", () => {
  it("flags incompatible Keto + Low Fat combination as error", () => {
    const conflicts = detectPreferenceConflicts({
      primaryDiet: "vegetarian",
      specialized: ["keto"],
      nutritionGoals: ["low_fat"],
    });
    expect(conflicts.some((c) => c.severity === "error" && c.title.includes("Keto"))).toBe(true);
  });

  it("evaluates health suitability softly for diabetes, GERD, and iron deficiency", () => {
    const mildIron = evaluateHealthSuitability(
      {
        spiceLevel: 1,
        nutrition: { calories: 250, protein: 16, carbs: 24, fat: 8, fiber: 7, sugar: 4, sodium: 320 },
        ingredients: [{ canonicalName: "spinach" }, { canonicalName: "lentil" }],
      },
      ["diabetes", "gerd", "iron_deficiency"],
    );
    expect(mildIron.scoreBonus).toBeGreaterThan(0);
    expect(mildIron.notes.length).toBeGreaterThanOrEqual(2);
  });
});

describe("Indian Regional Recipe Catalog & Image Safety", () => {
  it("includes broad Karnataka, Andhra, Telangana, Tamil, Kerala, and North Indian dishes", () => {
    const regions = new Set(INDIAN_REGIONAL_RECIPES.map((r) => r.region));
    expect(regions.has("karnataka")).toBe(true);
    expect(regions.has("andhra")).toBe(true);
    expect(regions.has("telangana")).toBe(true);
    expect(regions.has("tamil")).toBe(true);
    expect(regions.has("kerala")).toBe(true);
    expect(regions.has("punjabi")).toBe(true);
    expect(INDIAN_REGIONAL_RECIPES.length).toBeGreaterThanOrEqual(25);
  });

  it("never misassigns another dish photo to regional dishes (neutral placeholder instead)", () => {
    const bisi = INDIAN_REGIONAL_RECIPES.find((r) => r.name === "Bisi Bele Bath")!;
    expect(resolveRecipeImage({ name: bisi.name, image: bisi.image })).toBe(
      RECIPE_IMAGE_PLACEHOLDER,
    );
  });
});

describe("Weekly 7-Day Meal Planner", () => {
  it("generates a 28-meal Monday–Sunday plan respecting strict vegan & peanut allergy filters", () => {
    const catalog = INDIAN_REGIONAL_RECIPES.map((r, i) => toDetails(r, i + 100));
    const plan = generateWeeklyMealPlan({
      recipes: catalog,
      pantry: [
        { canonicalName: "spinach", name: "spinach", quantity: 250, unit: "g" },
        { canonicalName: "lentil", name: "lentil", quantity: 2, unit: "cup" },
      ],
      dietProfile: {
        dietaryTypes: ["vegan"],
        nutritionGoals: ["high_protein"],
        specialized: ["gluten_free"],
        additional: [],
      },
      allergies: ["peanut"],
      dislikedIngredients: [],
      healthConditions: [],
      preferredCuisines: ["karnataka", "andhra", "tamil"],
      maxCookingTime: 45,
      householdSize: 2,
      dailyCalorieTarget: 1900,
    });

    expect(plan.items.length).toBe(28);
    expect(plan.shoppingList.length).toBeGreaterThan(0);
    // Every selected recipe must have no peanut allergen and no meat/egg/dairy
    for (const item of plan.items) {
      expect(
        item.recipeSnapshot.ingredients.some((i) => i.canonicalName === "peanut" && !i.optional),
      ).toBe(false);
      expect(
        item.recipeSnapshot.ingredients.some(
          (i) => ["chicken", "egg", "paneer", "milk", "fish"].includes(i.canonicalName) && !i.optional,
        ),
      ).toBe(false);
    }
  });
});

describe("Predictive Food Intelligence & Counterfactual Decision Engine", () => {
  const catalog = INDIAN_REGIONAL_RECIPES.map((r, i) => toDetails(r, i + 200));

  function futureDate(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  it("never conflates volume (ml) with mass (g)", () => {
    expect(getUnitFamily("ml")).toBe("volume");
    expect(getUnitFamily("g")).toBe("mass");
    expect(getUnitFamily("count")).toBe("count");
  });

  it("evaluates the example family inventory and ranks cooking spinach-egg above buying more tomatoes", () => {
    const report = buildKitchenIntelligenceReport({
      inventory: [
        {
          id: 1,
          name: "Milk",
          canonicalName: "milk",
          quantity: 500,
          unit: "ml",
          category: "dairy",
          expiryDate: futureDate(2),
          storageType: "refrigerated",
          purchasePrice: 32,
          dailyConsumptionRate: 250,
        },
        {
          id: 2,
          name: "Tomatoes",
          canonicalName: "tomato",
          quantity: 4,
          unit: "count",
          category: "produce",
          expiryDate: futureDate(4),
          storageType: "refrigerated",
          purchasePrice: 32,
          dailyConsumptionRate: 0.4,
        },
        {
          id: 3,
          name: "Onions",
          canonicalName: "onion",
          quantity: 2,
          unit: "count",
          category: "produce",
          expiryDate: futureDate(12),
          storageType: "pantry",
          purchasePrice: 14,
        },
        {
          id: 4,
          name: "Spinach",
          canonicalName: "spinach",
          quantity: 250,
          unit: "g",
          category: "produce",
          expiryDate: futureDate(1),
          storageType: "refrigerated",
          purchasePrice: 35,
        },
        {
          id: 5,
          name: "Eggs",
          canonicalName: "egg",
          quantity: 6,
          unit: "count",
          category: "protein",
          expiryDate: futureDate(10),
          storageType: "refrigerated",
          purchasePrice: 45,
        },
      ],
      transactions: [],
      recipes: catalog,
      dietProfile: { dietaryTypes: ["none"], nutritionGoals: [], specialized: [], additional: [] },
      allergies: [],
      dislikedIngredients: [],
      healthConditions: [],
      householdSize: 2,
      windowDays: 7,
    });

    // Spinach must be flagged critical
    const spinach = report.allItems.find((i) => i.canonicalName === "spinach")!;
    expect(spinach.riskLevel).toBe("critical");

    // Milk supply is 500 / 250 = 2 days
    const milk = report.allItems.find((i) => i.canonicalName === "milk")!;
    expect(milk.estimatedDaysOfSupply).toBe(2);

    // Tomatoes flagged overstocked (4 pieces at 0.4/day = 10 days > 4d expiry)
    const tomato = report.allItems.find((i) => i.canonicalName === "tomato")!;
    expect(tomato.overstocked).toBe(true);

    // Counterfactual: top cook action outscores buying more tomatoes
    const cookAction = report.scenarios.find((s) => s.actionType === "cook_recipe");
    const buyMore = report.scenarios.find((s) => s.actionType === "buy_item");
    expect(cookAction).toBeDefined();
    expect(buyMore).toBeDefined();
    expect(cookAction!.score).toBeGreaterThan(buyMore!.score);
    expect(buyMore!.wasteRiskDelta).toBeGreaterThan(0);

    // 7-day forecast has 7 points
    expect(report.forecast).toHaveLength(7);
  });

  it("never recommends consuming expired food and handles missing dates/prices gracefully", () => {
    const report = buildKitchenIntelligenceReport({
      inventory: [
        {
          id: 10,
          name: "Expired Spinach",
          canonicalName: "spinach",
          quantity: 200,
          unit: "g",
          category: "produce",
          expiryDate: futureDate(-2),
          storageType: "refrigerated",
        },
        {
          id: 11,
          name: "Fresh Eggs",
          canonicalName: "egg",
          quantity: 4,
          unit: "count",
          category: "protein",
          expiryDate: null,
          purchasePrice: null,
        },
      ],
      transactions: [],
      recipes: catalog,
      dietProfile: { dietaryTypes: ["none"], nutritionGoals: [], specialized: [], additional: [] },
      allergies: [],
      dislikedIngredients: [],
      healthConditions: [],
      householdSize: 2,
    });

    const expired = report.allItems.find((i) => i.id === 10)!;
    expect(expired.riskLevel).toBe("expired");
    expect(expired.safetyNote).toContain("do NOT consume");

    // No cook scenario should consume expired spinach
    for (const s of report.scenarios.filter((sc) => sc.actionType === "cook_recipe")) {
      expect(s.ingredientsConsumed.some((i) => i.canonicalName === "spinach")).toBe(false);
    }

    // Missing prices transparently disclosed
    expect(report.metrics.hasActualPrices).toBe(false);
    expect(report.metrics.hasConsumptionHistory).toBe(false);
  });
});

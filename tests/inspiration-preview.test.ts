import { describe, expect, it } from "vitest";
import {
  buildInspirationRecipes,
  FALLBACK_INSPIRATION_RECIPES,
  resolveRecipeImage,
} from "../src/lib/recipes/images";
import type { RecipeWithDetails } from "../src/types";

describe("recipe image & inspiration preview builder", () => {
  it("resolves each recipe to its own verified dish photo", () => {
    expect(resolveRecipeImage({ name: "Creamy Tomato Pasta", cuisine: "italian" })).toBe(
      "/images/recipes/creamy-tomato-pasta.jpg",
    );
    expect(resolveRecipeImage({ name: "Avocado Toast", cuisine: "american" })).toBe(
      "/images/recipes/avocado-toast.jpg",
    );
    expect(resolveRecipeImage({ name: "Paneer Bhurji", cuisine: "indian" })).toBe(
      "/images/recipes/paneer-bhurji.jpg",
    );
    expect(resolveRecipeImage({ name: "Greek Salad", cuisine: "mediterranean" })).toBe(
      "/images/recipes/greek-salad.jpg",
    );
  });

  it("falls back safely to sample preview recipes when DB list is empty", () => {
    const previews = buildInspirationRecipes([]);
    expect(previews).toHaveLength(6);
    expect(previews[0]?.displayTitle).toBe("Creamy Tomato Pasta");
    expect(previews[0]?.isSamplePreview).toBe(true);
    expect(previews.every((r) => r.isSamplePreview)).toBe(true);
    expect(FALLBACK_INSPIRATION_RECIPES).toHaveLength(6);
  });

  it("maps real database recipes with verified IDs and estimated fiber/sugar", () => {
    const dbRecord: RecipeWithDetails = {
      id: 42,
      name: "Creamy Tomato Pasta",
      description: "Rich pasta",
      cuisine: "italian",
      mealType: "dinner",
      difficulty: "easy",
      preparationTime: 8,
      cookingTime: 17,
      totalTime: 25,
      servings: 2,
      dietaryTags: ["vegetarian"],
      allergens: ["gluten"],
      equipment: ["stove"],
      image: "/images/preview-tomato-pasta.jpg",
      nutrition: { calories: 440, protein: 14, carbs: 64, fat: 14 },
      spiceLevel: 1,
      isAiGenerated: false,
      popularity: 70,
      ingredients: [
        {
          id: 1,
          name: "pasta",
          canonicalName: "pasta",
          quantity: 180,
          unit: "g",
          optional: false,
        },
        {
          id: 2,
          name: "tomato",
          canonicalName: "tomato",
          quantity: 4,
          unit: "count",
          optional: false,
        },
      ],
      instructions: [{ id: 1, stepNumber: 1, instruction: "Boil pasta." }],
    };

    const previews = buildInspirationRecipes([dbRecord]);
    expect(previews[0]?.id).toBe(42);
    expect(previews[0]?.isSamplePreview).toBe(false);
    expect(previews[0]?.nutrition.calories).toBe(440);
    expect(previews[0]?.nutrition.fiber).toBeGreaterThan(0);
  });
});

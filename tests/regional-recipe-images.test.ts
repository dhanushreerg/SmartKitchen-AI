import { describe, expect, it } from "vitest";
import {
  RECIPE_IMAGE_PLACEHOLDER,
  isGeneratedRecipeAsset,
  recipeSlug,
  verifiedImageForRecipe,
} from "@/lib/recipes/recipe-image-manifest";
import { resolveRecipeImage } from "@/lib/recipes/images";
import { existsSync } from "fs";
import path from "path";

const regionalRecipes = [
  "Bisi Bele Bath", "Ragi Mudde with Bassaru", "Akki Rotti", "Neer Dosa",
  "Hesaru Bele Kosambari", "Ragi Rotti", "Maddur Vada", "Karnataka Vegetable Saaru",
  "Pesarattu", "Tomato Pappu", "Pulihora", "Gutti Vankaya",
  "Hyderabadi Vegetable Biryani", "Andhra Chicken Curry", "Ven Pongal", "Adai",
  "Lemon Rice", "Vegetable Kootu", "Chicken Chettinad", "Kadala Curry",
  "Kerala Avial", "Cabbage Thoran", "Kerala Fish Curry", "Rajma Chawal",
  "Palak Paneer", "Chole Masala", "Baingan Bharta", "Methi Thepla",
  "Vegetable Pulao", "Khaman Dhokla", "Sprouts Chaat", "Chana Sundal",
  "Paneer Tikka Skillet", "Spinach & Egg Curry", "Egg Bhurji",
  "Pepper Chicken Dry", "Masala Corn Bowl",
];

describe("regional recipe photo generation", () => {
  it("does not assign vector illustrations to regional recipes", () => {
    expect(regionalRecipes).toHaveLength(37);
    for (const name of regionalRecipes) {
      expect(verifiedImageForRecipe(name)).toBeNull();
      expect(resolveRecipeImage({ name })).toBe(RECIPE_IMAGE_PLACEHOLDER);
      const svgPath = path.join(process.cwd(), "public", "images", "recipes", `${recipeSlug(name)}.svg`);
      expect(existsSync(svgPath)).toBe(false);
    }
  });

  it("recognizes only recipe-specific generated photo paths", () => {
    for (const name of regionalRecipes) {
      expect(isGeneratedRecipeAsset(`/images/recipes/${recipeSlug(name)}.webp`)).toBe(true);
    }
  });
});

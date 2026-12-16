import { readFileSync } from "fs";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveRecipeImage } from "../src/lib/recipes/images";
import {
  RECIPE_IMAGE_PLACEHOLDER,
  assetMatchesRecipe,
  genuinePreviewForRecipe,
  isGeneratedRecipeAsset,
  isVerifiedRecipeAsset,
  recipeSlug,
  verifiedImageForRecipe,
} from "../src/lib/recipes/recipe-image-manifest";

const SAVED_ENV = { ...process.env };

const PUBLIC_DIR = path.join(process.cwd(), "public");

const SEEDED_RECIPES: Array<{ name: string; expectedImage: string }> = [
  { name: "Cheese Tomato Omelette", expectedImage: "/images/recipes/cheese-tomato-omelette.jpg" },
  { name: "Egg & Cheese Sandwich", expectedImage: "/images/recipes/egg-cheese-sandwich.jpg" },
  { name: "Shakshuka", expectedImage: "/images/recipes/shakshuka.jpg" },
  { name: "Masala Omelette", expectedImage: "/images/recipes/masala-omelette.jpg" },
  { name: "Grilled Cheese", expectedImage: "/images/recipes/grilled-cheese.jpg" },
  { name: "Tomato Cheese Toast", expectedImage: "/images/recipes/tomato-cheese-toast.jpg" },
  { name: "French Toast", expectedImage: "/images/recipes/french-toast.jpg" },
  { name: "Masala Toast", expectedImage: "/images/recipes/masala-toast.jpg" },
  { name: "Vegetable Sandwich", expectedImage: "/images/recipes/vegetable-sandwich.jpg" },
  { name: "Paneer Sandwich", expectedImage: "/images/recipes/paneer-sandwich.jpg" },
  { name: "Paneer Bhurji", expectedImage: "/images/recipes/paneer-bhurji.jpg" },
  { name: "Tomato Pasta", expectedImage: "/images/recipes/tomato-pasta.jpg" },
  { name: "Pasta Arrabbiata", expectedImage: "/images/recipes/pasta-arrabbiata.jpg" },
  { name: "Aloo Fry", expectedImage: "/images/recipes/aloo-fry.jpg" },
  { name: "Aloo Paratha", expectedImage: "/images/recipes/aloo-paratha.jpg" },
  { name: "Vegetable Fried Rice", expectedImage: "/images/recipes/vegetable-fried-rice.jpg" },
  { name: "Egg Fried Rice", expectedImage: "/images/recipes/egg-fried-rice.jpg" },
  { name: "Chickpea Salad", expectedImage: "/images/recipes/chickpea-salad.jpg" },
  { name: "Greek Salad", expectedImage: "/images/recipes/greek-salad.jpg" },
  { name: "Vegetable Upma", expectedImage: "/images/recipes/vegetable-upma.jpg" },
  { name: "Poha", expectedImage: "/images/recipes/poha.jpg" },
  { name: "Spinach Egg Scramble", expectedImage: "/images/recipes/spinach-egg-scramble.jpg" },
  { name: "Caprese Toast", expectedImage: "/images/recipes/caprese-toast.jpg" },
  { name: "Onion Tomato Curry", expectedImage: "/images/recipes/onion-tomato-curry.jpg" },
  { name: "Garlic Butter Pasta", expectedImage: "/images/recipes/garlic-butter-pasta.jpg" },
  { name: "Veggie Omelette Wrap", expectedImage: "/images/recipes/veggie-omelette-wrap.jpg" },
  { name: "Potato Cheese Balls", expectedImage: "/images/recipes/potato-cheese-balls.jpg" },
  { name: "Tomato Soup", expectedImage: "/images/recipes/tomato-soup.jpg" },
  { name: "Chicken Stir Fry", expectedImage: "/images/recipes/chicken-stir-fry.jpg" },
  { name: "Chicken Curry", expectedImage: "/images/recipes/chicken-curry.jpg" },
  { name: "Veg Quesadilla", expectedImage: "/images/recipes/veg-quesadilla.jpg" },
  { name: "Bean Tacos", expectedImage: "/images/recipes/bean-tacos.jpg" },
  { name: "Mushroom Stir Fry", expectedImage: "/images/recipes/mushroom-stir-fry.jpg" },
  { name: "Avocado Toast", expectedImage: "/images/recipes/avocado-toast.jpg" },
  { name: "Lentil Dal", expectedImage: "/images/recipes/lentil-dal.jpg" },
  { name: "Veggie Scramble Bowl", expectedImage: "/images/recipes/veggie-scramble-bowl.jpg" },
  { name: "Cheese Quesadilla", expectedImage: "/images/recipes/cheese-quesadilla.jpg" },
  { name: "Spinach Tomato Pasta", expectedImage: "/images/recipes/spinach-tomato-pasta.jpg" },
  { name: "Egg Curry", expectedImage: "/images/recipes/egg-curry.jpg" },
  { name: "Breakfast Burrito", expectedImage: "/images/recipes/breakfast-burrito.jpg" },
  { name: "Garlic Bread", expectedImage: "/images/recipes/garlic-bread.jpg" },
  { name: "Potato Hash", expectedImage: "/images/recipes/potato-hash.jpg" },
  { name: "Mediterranean Egg Plate", expectedImage: "/images/recipes/mediterranean-egg-plate.jpg" },
  { name: "Tofu Scramble", expectedImage: "/images/recipes/tofu-scramble.jpg" },
  { name: "Cheese Tomato Melt", expectedImage: "/images/recipes/cheese-tomato-melt.jpg" },
  { name: "Simple Fried Eggs on Toast", expectedImage: "/images/recipes/simple-fried-eggs-on-toast.jpg" },
  { name: "Stovetop Chili", expectedImage: "/images/recipes/stovetop-chili.jpg" },
];

beforeEach(() => {
  delete process.env.OPENAI_API_KEY;
  delete process.env.IMAGE_ADMIN_TOKEN;
  delete process.env.CRON_SECRET;
});

afterEach(() => {
  process.env = { ...SAVED_ENV };
});

describe("recipe image manifest", () => {
  it("maps every seeded recipe to its own verified local asset", () => {
    for (const { name, expectedImage } of SEEDED_RECIPES) {
      expect(verifiedImageForRecipe(name)).toBe(expectedImage);
    }
  });

  it("every verified manifest image file exists on disk", () => {
    for (const { expectedImage } of SEEDED_RECIPES) {
      expect(readFileSync(path.join(PUBLIC_DIR, expectedImage))).toBeInstanceOf(Buffer);
    }
  });

  it("recipeSlug produces stable slugs", () => {
    expect(recipeSlug("Egg & Cheese Sandwich")).toBe("egg-cheese-sandwich");
    expect(recipeSlug("Paneer Bhurji")).toBe("paneer-bhurji");
    expect(recipeSlug("Vegetable Fried Rice")).toBe("vegetable-fried-rice");
  });
});

describe("resolveRecipeImage", () => {
  it("returns the verified manifest image for each seeded recipe", () => {
    for (const { name, expectedImage } of SEEDED_RECIPES) {
      expect(resolveRecipeImage({ name })).toBe(expectedImage);
    }
  });

  it("returns the placeholder when no verified image exists", () => {
    expect(resolveRecipeImage({ name: "Non Existent Recipe" })).toBe(
      RECIPE_IMAGE_PLACEHOLDER,
    );
  });

  it("does not fall through to unrelated recipe images", () => {
    expect(
      resolveRecipeImage({ name: "Tomato Cheese Toast" }),
    ).not.toBe("/images/recipes/avocado-toast.jpg");
    expect(
      resolveRecipeImage({ name: "Paneer Sandwich" }),
    ).not.toBe("/images/recipes/paneer-bhurji.jpg");
    expect(
      resolveRecipeImage({ name: "Chickpea Salad" }),
    ).not.toBe("/images/recipes/greek-salad.jpg");
  });

  it("assetMatchesRecipe returns true only for the correct pairing", () => {
    expect(assetMatchesRecipe("/images/recipes/tomato-pasta.jpg", "Tomato Pasta")).toBe(
      true,
    );
    expect(
      assetMatchesRecipe("/images/recipes/tomato-pasta.jpg", "Creamy Tomato Pasta"),
    ).toBe(false);
    expect(assetMatchesRecipe(RECIPE_IMAGE_PLACEHOLDER, "Tomato Pasta")).toBe(false);
    expect(assetMatchesRecipe("", "Tomato Pasta")).toBe(false);
  });

  it("isVerifiedRecipeAsset accepts only manifest paths", () => {
    expect(isVerifiedRecipeAsset("/images/recipes/tomato-pasta.jpg")).toBe(true);
    expect(isVerifiedRecipeAsset("/images/recipes/avocado-toast.jpg")).toBe(true);
    expect(isVerifiedRecipeAsset(RECIPE_IMAGE_PLACEHOLDER)).toBe(false);
    expect(isVerifiedRecipeAsset(null as unknown as string)).toBe(false);
    expect(isVerifiedRecipeAsset("https://example.com/photo.jpg")).toBe(false);
  });

  it("genuinePreviewForRecipe returns preview image for featured recipes", () => {
    expect(genuinePreviewForRecipe("Creamy Tomato Pasta")).toBe(
      "/images/preview-tomato-pasta.jpg",
    );
    expect(genuinePreviewForRecipe("Avocado Toast")).toBe(
      "/images/preview-avocado-toast.jpg",
    );
    expect(genuinePreviewForRecipe("Paneer Bhurji")).toBe(
      "/images/preview-paneer-bowl.jpg",
    );
    expect(genuinePreviewForRecipe("Vegetable Oats Chilla")).toBe(
      "/images/preview-oats-chilla.jpg",
    );
    expect(genuinePreviewForRecipe("Non Existent Recipe")).toBeNull();
  });
});

describe("generated-asset resolution", () => {
  it("serves a generated asset only when it belongs to that exact recipe", () => {
    // Generated photos are now part of the pipeline: a webp saved for this
    // recipe is served, but never for a different dish.
    expect(
      resolveRecipeImage({ name: "Vegetable Manchurian", image: "/images/recipes/vegetable-manchurian.webp" }),
    ).toBe("/images/recipes/vegetable-manchurian.webp");
    expect(
      resolveRecipeImage({ name: "Vegetable Manchurian", image: "/images/recipes/some-other-dish.webp" }),
    ).toBe(RECIPE_IMAGE_PLACEHOLDER);
  });

  it("rejects another recipe's generated file in favor of the right photo", () => {
    expect(
      resolveRecipeImage({ name: "Avocado Toast", image: "/images/recipes/vegetable-manchurian.webp" }),
    ).toBe("/images/recipes/avocado-toast.jpg");
  });

  it("accepts only the preview that genuinely depicts the dish", () => {
    expect(genuinePreviewForRecipe("Creamy Tomato Pasta")).toBe(
      "/images/preview-tomato-pasta.jpg",
    );
    expect(genuinePreviewForRecipe("Avocado Toast")).toBe(
      "/images/preview-avocado-toast.jpg",
    );
    expect(genuinePreviewForRecipe("Paneer Bhurji")).toBe(
      "/images/preview-paneer-bowl.jpg",
    );
    expect(genuinePreviewForRecipe("Vegetable Oats Chilla")).toBe(
      "/images/preview-oats-chilla.jpg",
    );
    expect(genuinePreviewForRecipe("Non Existent Recipe")).toBeNull();
  });
});

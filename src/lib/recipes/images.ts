import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import {
  RECIPE_IMAGE_BASE,
  RECIPE_IMAGE_PLACEHOLDER,
  VERIFIED_RECIPE_IMAGES,
  assetMatchesRecipe,
  generatedAssetMatchesRecipe,
  genuinePreviewForRecipe,
  isGeneratedRecipeAsset,
  isVerifiedRecipeAsset,
  recipeSlug,
  verifiedImageForRecipe,
} from "@/lib/recipes/recipe-image-manifest";
import type { NutritionInfo, RecipeWithDetails } from "@/types";

export {
  RECIPE_IMAGE_PLACEHOLDER,
  recipeSlug,
  verifiedImageForRecipe,
} from "@/lib/recipes/recipe-image-manifest";

/** Called after rows are corrected so no stale entry survives a re-sync. */
export function clearRecipeImageCache(): void {
  imageCache.clear();
}

export interface RecipeImageInput {
  /** Stable recipe identifier — the cache key. Never rely on titles alone. */
  id?: number | null;
  name: string;
  description?: string | null;
  cuisine?: string | null;
  region?: string | null;
  /** Value stored on the recipe row (seeded, synced or AI-generated). */
  image?: string | null;
  /** True for dynamically generated dishes (affects generated-asset handling). */
  isAiGenerated?: boolean;
}

/** Resolution cache keyed by recipe id (or slug for id-less rows). */
const imageCache = new Map<string, string>();

/**
 * Cache key = stable recipe identity + the asset currently stored on the row.
 * Including the stored value means a corrected row can never keep serving the
 * previous (wrong or placeholder) result.
 */
function cacheKey(input: RecipeImageInput): string {
  const identity = input.id != null ? `id:${input.id}` : `name:${recipeSlug(input.name)}`;
  return `${identity}|${input.image ?? ""}`;
}

/**
 * Resolve the photo for a recipe.
 *
 * Priority 1: verified recipe-specific local photograph (manifest)
 * Priority 2: generated recipe-specific local/persistent photograph
 * Priority 3: genuine preview photograph for the exact matching dish
 * Priority 4: neutral placeholder — never another dish's photo
 *
 * The old keyword heuristics are intentionally absent because they caused
 * mismatched imagery. AI-generated assets are accepted only when their filename
 * slug matches the exact recipe identity.
 */
export function resolveRecipeImage(input: RecipeImageInput): string {
  const key = cacheKey(input);
  const cached = imageCache.get(key);
  if (cached) {
    // Reuse only when the cached asset is still valid for this recipe identity,
    // so renames, corrections and mismatches never serve a stale photo.
    const stillValid =
      cached === RECIPE_IMAGE_PLACEHOLDER
        ? !verifiedImageForRecipe(input.name) &&
          !(input.image && isGeneratedRecipeAsset(input.image) && generatedAssetMatchesRecipe(input.image, input.name))
        : assetMatchesRecipe(cached, input.name) ||
          (isGeneratedRecipeAsset(cached) && generatedAssetMatchesRecipe(cached, input.name));
    if (stillValid) return cached;
    imageCache.delete(key);
  }

  const resolved = computeRecipeImage(input);
  imageCache.set(key, resolved);
  return resolved;
}

function computeRecipeImage(input: RecipeImageInput): string {
  // Priority 1: the manifest asset verified for this exact recipe identity.
  // Curated recipes always win, so a generated file can never displace them.
  const verified = verifiedImageForRecipe(input.name);
  if (verified) return verified;

  // Priority 2: a generated asset persisted for THIS recipe (local .webp or a
  // persistent object-storage URL). Filename slug must match the recipe slug.
  if (
    input.image &&
    isGeneratedRecipeAsset(input.image) &&
    generatedAssetMatchesRecipe(input.image, input.name)
  ) {
    return input.image;
  }

  // Priority 3: the genuine preview photo that actually depicts this dish.
  const genuinePreview = genuinePreviewForRecipe(input.name);
  if (genuinePreview && input.image === genuinePreview) return genuinePreview;

  // Priority 4: neutral placeholder — never another dish's photo.
  return RECIPE_IMAGE_PLACEHOLDER;
}

export interface InspirationRecipe {
  id: number | null;
  displayTitle: string;
  name: string;
  description: string;
  cuisine: string;
  mealType: string;
  difficulty: string;
  preparationTime: number;
  cookingTime: number;
  totalTime: number;
  servings: number;
  image: string;
  dietaryTags: string[];
  equipment: string[];
  nutrition: NutritionInfo;
  ingredients: Array<{
    name: string;
    quantity: number;
    unit: string;
    optional: boolean;
  }>;
  instructions: string[];
  isSamplePreview: boolean;
}

const FEATURED_SPECS: Array<{
  matchNames: string[];
  displayTitle: string;
  image: string;
}> = [
  {
    matchNames: ["creamy tomato pasta", "tomato pasta"],
    displayTitle: "Creamy Tomato Pasta",
    image: "/images/preview-tomato-pasta.jpg",
  },
  {
    matchNames: ["avocado toast"],
    displayTitle: "Healthy Avocado Toast",
    image: "/images/preview-avocado-toast.jpg",
  },
  {
    matchNames: ["vegetable fried rice"],
    displayTitle: "Vegetable Rice Bowl",
    image: "/images/preview-rice-bowl.jpg",
  },
  {
    matchNames: ["paneer bhurji", "paneer sandwich"],
    displayTitle: "High-Protein Paneer Bowl",
    image: "/images/preview-paneer-bowl.jpg",
  },
  {
    matchNames: ["vegetable oats chilla", "vegetable upma"],
    displayTitle: "Vegetable Oats Chilla",
    image: "/images/preview-oats-chilla.jpg",
  },
  {
    matchNames: ["greek salad", "chickpea salad"],
    displayTitle: "Fresh Mediterranean Salad",
    image: "/images/preview-mediterranean-salad.jpg",
  },
];

/**
 * Sample previews used only when the database has no recipes yet. Each entry is
 * labelled `isSamplePreview` and never pretends to be a user recommendation.
 */
export const FALLBACK_INSPIRATION_RECIPES: InspirationRecipe[] = [
  {
    id: null,
    displayTitle: "Creamy Tomato Pasta",
    name: "Creamy Tomato Pasta",
    description:
      "Velvety roasted-tomato cream sauce tossed with al dente pasta, garlic, and fresh sweet basil.",
    cuisine: "italian",
    mealType: "dinner",
    difficulty: "easy",
    preparationTime: 8,
    cookingTime: 17,
    totalTime: 25,
    servings: 2,
    image: "/images/preview-tomato-pasta.jpg",
    dietaryTags: ["vegetarian"],
    equipment: ["stove"],
    nutrition: {
      calories: 440,
      protein: 14,
      carbs: 64,
      fat: 14,
      fiber: 6.5,
      sugar: 9.8,
      estimatedFiberSugar: true,
      source: "estimate",
    },
    ingredients: [
      { name: "pasta", quantity: 180, unit: "g", optional: false },
      { name: "tomato", quantity: 4, unit: "count", optional: false },
      { name: "garlic", quantity: 3, unit: "clove", optional: false },
      { name: "milk", quantity: 80, unit: "ml", optional: false },
      { name: "cheese", quantity: 30, unit: "g", optional: true },
      { name: "olive oil", quantity: 1, unit: "tbsp", optional: false },
      { name: "basil", quantity: 6, unit: "count", optional: true },
    ],
    instructions: [
      "Boil pasta in generously salted water until al dente, reserving a splash of pasta water.",
      "Sauté minced garlic in olive oil until fragrant, then simmer diced tomatoes into a jammy sauce.",
      "Stir in milk and optional grated cheese over gentle heat until silky.",
      "Toss pasta through the sauce and finish with fresh basil leaves.",
    ],
    isSamplePreview: true,
  },
  {
    id: null,
    displayTitle: "Healthy Avocado Toast",
    name: "Avocado Toast",
    description:
      "Creamy smashed avocado on crisp artisan toast with cherry tomatoes, lemon, and chili flakes.",
    cuisine: "american",
    mealType: "breakfast",
    difficulty: "easy",
    preparationTime: 5,
    cookingTime: 5,
    totalTime: 10,
    servings: 1,
    image: "/images/preview-avocado-toast.jpg",
    dietaryTags: ["vegetarian", "vegan"],
    equipment: ["stove"],
    nutrition: {
      calories: 320,
      protein: 8,
      carbs: 28,
      fat: 20,
      fiber: 6.5,
      sugar: 6.2,
      estimatedFiberSugar: true,
      source: "estimate",
    },
    ingredients: [
      { name: "bread", quantity: 2, unit: "slice", optional: false },
      { name: "avocado", quantity: 1, unit: "count", optional: false },
      { name: "lemon", quantity: 0.25, unit: "count", optional: true },
      { name: "tomato", quantity: 0.5, unit: "count", optional: true },
      { name: "chili flakes", quantity: 1, unit: "pinch", optional: true },
    ],
    instructions: [
      "Toast bread slices until golden and crisp.",
      "Mash ripe avocado with lemon juice and a pinch of salt, then spread generously.",
      "Top with sliced cherry tomatoes and chili flakes.",
    ],
    isSamplePreview: true,
  },
  {
    id: null,
    displayTitle: "Vegetable Rice Bowl",
    name: "Vegetable Fried Rice",
    description:
      "Fragrant wok-tossed rice bowl loaded with colorful crisp-tender vegetables, garlic, and scallions.",
    cuisine: "asian",
    mealType: "dinner",
    difficulty: "easy",
    preparationTime: 10,
    cookingTime: 15,
    totalTime: 25,
    servings: 2,
    image: "/images/preview-rice-bowl.jpg",
    dietaryTags: ["vegetarian", "vegan"],
    equipment: ["stove"],
    nutrition: {
      calories: 380,
      protein: 10,
      carbs: 62,
      fat: 10,
      fiber: 8,
      sugar: 8.5,
      estimatedFiberSugar: true,
      source: "estimate",
    },
    ingredients: [
      { name: "rice", quantity: 2, unit: "cup", optional: false },
      { name: "carrot", quantity: 1, unit: "count", optional: false },
      { name: "onion", quantity: 1, unit: "count", optional: false },
      { name: "peas", quantity: 0.5, unit: "cup", optional: true },
      { name: "garlic", quantity: 2, unit: "clove", optional: false },
      { name: "soy sauce", quantity: 2, unit: "tbsp", optional: false },
    ],
    instructions: [
      "Fluff cooled cooked rice so grains stay separate.",
      "Stir-fry garlic, onion, carrots, and peas over brisk heat.",
      "Add rice and soy sauce, tossing until glossy and aromatic.",
    ],
    isSamplePreview: true,
  },
  {
    id: null,
    displayTitle: "High-Protein Paneer Bowl",
    name: "Paneer Bhurji",
    description:
      "Golden spiced paneer scramble with ripe tomatoes, aromatics, and fresh herbs — rich in protein.",
    cuisine: "indian",
    mealType: "lunch",
    difficulty: "easy",
    preparationTime: 8,
    cookingTime: 12,
    totalTime: 20,
    servings: 2,
    image: "/images/preview-paneer-bowl.jpg",
    dietaryTags: ["vegetarian", "high-protein", "low-carb", "gluten-free"],
    equipment: ["stove"],
    nutrition: {
      calories: 300,
      protein: 20,
      carbs: 10,
      fat: 20,
      fiber: 6.5,
      sugar: 2.2,
      estimatedFiberSugar: true,
      source: "estimate",
    },
    ingredients: [
      { name: "paneer", quantity: 150, unit: "g", optional: false },
      { name: "onion", quantity: 1, unit: "count", optional: false },
      { name: "tomato", quantity: 1, unit: "count", optional: false },
      { name: "oil", quantity: 1, unit: "tbsp", optional: false },
      { name: "garam masala", quantity: 0.5, unit: "tsp", optional: true },
    ],
    instructions: [
      "Sauté finely chopped onion in warm oil until translucent, then soften tomatoes with spices.",
      "Fold in crumbled paneer and cook gently for 5 minutes so it stays tender.",
      "Finish with garam masala and fresh herbs.",
    ],
    isSamplePreview: true,
  },
  {
    id: null,
    displayTitle: "Vegetable Oats Chilla",
    name: "Vegetable Oats Chilla",
    description:
      "Wholesome savory Indian oats pancakes studded with grated carrots, spinach, tomato, and warm spices.",
    cuisine: "indian",
    mealType: "breakfast",
    difficulty: "easy",
    preparationTime: 10,
    cookingTime: 10,
    totalTime: 20,
    servings: 2,
    image: "/images/preview-oats-chilla.jpg",
    dietaryTags: ["vegetarian", "high-protein", "low-calorie"],
    equipment: ["stove"],
    nutrition: {
      calories: 260,
      protein: 11,
      carbs: 38,
      fat: 7,
      fiber: 8,
      sugar: 5.5,
      estimatedFiberSugar: true,
      source: "estimate",
    },
    ingredients: [
      { name: "oats", quantity: 1, unit: "cup", optional: false },
      { name: "yogurt", quantity: 0.25, unit: "cup", optional: true },
      { name: "carrot", quantity: 1, unit: "count", optional: false },
      { name: "spinach", quantity: 40, unit: "g", optional: false },
      { name: "tomato", quantity: 0.5, unit: "count", optional: false },
      { name: "oil", quantity: 1, unit: "tbsp", optional: false },
    ],
    instructions: [
      "Blend rolled oats into flour and whisk with water and optional yogurt into a smooth batter.",
      "Fold in finely chopped carrot, spinach, tomato, cumin, and salt.",
      "Cook thin golden pancakes on a lightly oiled skillet for 2–3 minutes per side.",
    ],
    isSamplePreview: true,
  },
  {
    id: null,
    displayTitle: "Fresh Mediterranean Salad",
    name: "Greek Salad",
    description:
      "Crisp cucumbers, sun-ripened tomatoes, red onion, and creamy feta dressed with extra-virgin olive oil.",
    cuisine: "mediterranean",
    mealType: "lunch",
    difficulty: "easy",
    preparationTime: 12,
    cookingTime: 0,
    totalTime: 12,
    servings: 2,
    image: "/images/preview-mediterranean-salad.jpg",
    dietaryTags: ["vegetarian", "gluten-free", "low-calorie"],
    equipment: [],
    nutrition: {
      calories: 220,
      protein: 8,
      carbs: 14,
      fat: 16,
      fiber: 6.5,
      sugar: 3.1,
      estimatedFiberSugar: true,
      source: "estimate",
    },
    ingredients: [
      { name: "tomato", quantity: 2, unit: "count", optional: false },
      { name: "cucumber", quantity: 1, unit: "count", optional: false },
      { name: "onion", quantity: 0.5, unit: "count", optional: false },
      { name: "feta", quantity: 60, unit: "g", optional: false },
      { name: "olive oil", quantity: 2, unit: "tbsp", optional: false },
      { name: "oregano", quantity: 0.5, unit: "tsp", optional: true },
    ],
    instructions: [
      "Cut ripe tomatoes and crisp cucumber into bite-sized wedges; thinly slice onion.",
      "Tumble into a chilled bowl and scatter crumbled feta over the top.",
      "Drizzle with olive oil, lemon juice, and dried oregano just before serving.",
    ],
    isSamplePreview: true,
  },
];

export function buildInspirationRecipes(
  dbRecipes: RecipeWithDetails[],
): InspirationRecipe[] {
  if (!dbRecipes || dbRecipes.length === 0) {
    return FALLBACK_INSPIRATION_RECIPES;
  }

  const byLowerName = new Map(dbRecipes.map((r) => [r.name.toLowerCase(), r]));
  const selected: InspirationRecipe[] = [];
  const usedIds = new Set<number>();

  for (let idx = 0; idx < FEATURED_SPECS.length; idx++) {
    const spec = FEATURED_SPECS[idx];
    let found: RecipeWithDetails | undefined;
    for (const candidate of spec.matchNames) {
      const hit = byLowerName.get(candidate);
      if (hit && !usedIds.has(hit.id)) {
        found = hit;
        break;
      }
    }

    if (!found) {
      selected.push(FALLBACK_INSPIRATION_RECIPES[idx]);
      continue;
    }

    usedIds.add(found.id);
    const nutrition = estimateRecipeNutrition({
      calories: found.nutrition?.calories,
      protein: found.nutrition?.protein,
      carbs: found.nutrition?.carbs,
      fat: found.nutrition?.fat,
      ingredients: found.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
      dietaryTags: found.dietaryTags,
    });

    // Real recipes use their own verified dish photo, so the preview card always
    // matches the card that opens when the user clicks through.
    const verifiedImage = verifiedImageForRecipe(found.name);
    const image = verifiedImage ?? spec.image;

    selected.push({
      id: found.id,
      displayTitle: spec.displayTitle,
      name: found.name,
      description: found.description,
      cuisine: found.cuisine,
      mealType: found.mealType,
      difficulty: found.difficulty,
      preparationTime: found.preparationTime,
      cookingTime: found.cookingTime,
      totalTime: found.totalTime,
      servings: found.servings,
      image,
      dietaryTags: found.dietaryTags,
      equipment: found.equipment,
      nutrition,
      ingredients: found.ingredients.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unit: i.unit,
        optional: i.optional,
      })),
      instructions: found.instructions.map((s) => s.instruction),
      isSamplePreview: false,
    });
  }

  return selected;
}

import { mkdtempSync, readFileSync, existsSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RecipeImageError,
  buildRecipeImagePrompt,
  generateRecipeImageBytes,
} from "../src/lib/ai/recipe-image-generator";
import { createMemoryJobStore, deriveImageStatus } from "../src/lib/recipes/image-jobs";
import {
  assertValidImageBytes,
  detectImageFormat,
  generatedImageFilename,
  normalizeToWebp,
  saveRecipeImage,
} from "../src/lib/recipes/image-storage";
import { isGeneratedAssetForRecipe, processRecipeImageJobs } from "../src/lib/recipes/image-worker";
import { resolveRecipeImage } from "../src/lib/recipes/images";
import {
  RECIPE_IMAGE_PLACEHOLDER,
  generatedAssetMatchesRecipe,
  isGeneratedRecipeAsset,
} from "../src/lib/recipes/recipe-image-manifest";
import {
  extractDish,
  isKnownIngredient,
  parseSearchQuery,
  stripNoise,
} from "../src/lib/search/query-parser";
import { scoreDishRelevance } from "../src/lib/search/retrieval";

const SAVED_ENV = { ...process.env };
const REAL_PHOTO = readFileSync(path.join(process.cwd(), "public/images/recipes/avocado-toast.jpg"));

beforeEach(() => {
  delete process.env.OPENAI_API_KEY;
  delete process.env.AI_API_KEY;
  delete process.env.VISION_API_KEY;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.RECIPE_IMAGE_STORAGE;
  delete process.env.RECIPE_IMAGE_LOCAL_DIR;
  delete process.env.RECIPE_IMAGE_ALLOW_EPHEMERAL;
  delete process.env.VERCEL;
});

afterEach(() => {
  vi.unstubAllEnvs();
  process.env = { ...SAVED_ENV };
  vi.restoreAllMocks();
});

/* ================================================================== */
/* BUG 2 — natural-language query understanding                        */
/* ================================================================== */

describe("query parser: sentences are never treated as ingredients", () => {
  it("rejects whole sentences and interrogatives as ingredients", () => {
    expect(isKnownIngredient("how to make biryani")).toBe(false);
    expect(isKnownIngredient("give me chicken biryani")).toBe(false);
    expect(isKnownIngredient("what can i cook")).toBe(false);
    expect(isKnownIngredient("recipes for dinner")).toBe(false);
  });

  it("accepts genuine ingredients, including multi-word ones", () => {
    expect(isKnownIngredient("egg")).toBe(true);
    expect(isKnownIngredient("tomato")).toBe(true);
    expect(isKnownIngredient("paneer")).toBe(true);
    expect(isKnownIngredient("green peas")).toBe(true);
    expect(isKnownIngredient("soy sauce")).toBe(true);
  });

  it("strips interrogative and imperative noise", () => {
    expect(stripNoise("How to make biryani?")).toBe("biryani");
    expect(stripNoise("Give me chicken biryani")).toBe("chicken biryani");
    expect(stripNoise("What can I cook with eggs and tomatoes?")).toContain("eggs");
  });

  it("extracts the requested dish separately from ingredients", () => {
    expect(extractDish("biryani", "how to make biryani").dish).toBe("biryani");
    expect(extractDish("chicken biryani", "give me chicken biryani").dish).toBe("chicken biryani");
    expect(extractDish("eggs and tomatoes", "what can i cook with eggs and tomatoes").dish).toBeNull();
  });
});

describe("query parser: the 12 required test queries", () => {
  it("1. How to make biryani? → specific_dish, dish=biryani, no bogus ingredient", () => {
    const q = parseSearchQuery("How to make biryani?");
    expect(q.intent).toBe("specific_dish");
    expect(q.dish).toBe("biryani");
    expect(q.ingredients).toEqual([]);
    expect(q.ingredients.some((i) => i.includes("how"))).toBe(false);
    expect(q.sortBy).toBe("relevance");
  });

  it("2. Give me chicken biryani. → specific_dish with the fuller dish name", () => {
    const q = parseSearchQuery("Give me chicken biryani.");
    expect(q.intent).toBe("specific_dish");
    expect(q.dish).toBe("chicken biryani");
  });

  it("3. How do I make vegetable pulao? → specific_dish", () => {
    const q = parseSearchQuery("How do I make vegetable pulao?");
    expect(q.intent).toBe("specific_dish");
    expect(q.dish).toBe("vegetable pulao");
  });

  it("4. What can I cook with eggs and tomatoes? → ingredient_based", () => {
    const q = parseSearchQuery("What can I cook with eggs and tomatoes?");
    expect(q.intent).toBe("ingredient_based");
    expect(q.dish).toBeNull();
    expect(q.ingredients).toEqual(expect.arrayContaining(["egg", "tomato"]));
    expect(q.ingredients.every((i) => i.length < 20)).toBe(true);
  });

  it("5. Suggest a high-protein vegetarian breakfast. → nutrition + diet + meal", () => {
    const q = parseSearchQuery("Suggest a high-protein vegetarian breakfast.");
    expect(q.nutritionGoals).toContain("high_protein");
    expect(q.dietaryType).toBe("vegetarian");
    expect(q.mealType).toBe("breakfast");
    expect(["nutrition_based", "combination"]).toContain(q.intent);
  });

  it("6. Healthy Karnataka breakfast under 20 minutes. → region + meal + time", () => {
    const q = parseSearchQuery("Healthy Karnataka breakfast under 20 minutes.");
    expect(q.region).toBe("karnataka");
    expect(q.cuisine).toBe("indian");
    expect(q.mealType).toBe("breakfast");
    expect(q.maxCookingTime).toBe(20);
    expect(q.intent).toBe("combination");
  });

  it("7. Something spicy with potatoes. → ingredient + spice", () => {
    const q = parseSearchQuery("Something spicy with potatoes.");
    expect(q.ingredients).toContain("potato");
    expect(q.spiceLevel).toBe(3);
    expect(q.intent).toBe("ingredient_based");
  });

  it("8. Give me a Jain dinner without onion or garlic. → jain + exclusions", () => {
    const q = parseSearchQuery("Give me a Jain dinner without onion or garlic.");
    expect(q.dietaryType).toBe("jain");
    expect(q.mealType).toBe("dinner");
    expect(q.excludedIngredients).toEqual(expect.arrayContaining(["onion", "garlic"]));
    // Excluded items must never also appear as desired ingredients.
    expect(q.ingredients).toEqual([]);
    expect(q.ingredients.some((i) => q.excludedIngredients.includes(i))).toBe(false);
  });

  it("keeps wanted ingredients while honouring a partial exclusion", () => {
    const q = parseSearchQuery("Suggest a low-calorie dinner using spinach and paneer without onion.");
    expect(q.ingredients).toEqual(expect.arrayContaining(["spinach", "paneer"]));
    expect(q.excludedIngredients).toContain("onion");
    expect(q.ingredients).not.toContain("onion");
  });

  it("9. High-protein dinner with at least 30 g protein. → minProteinG=30", () => {
    const q = parseSearchQuery("High-protein dinner with at least 30 g protein.");
    expect(q.minProteinG).toBe(30);
    expect(q.nutritionGoals).toContain("high_protein");
    expect(q.mealType).toBe("dinner");
    expect(q.sortBy).toBe("protein");
  });

  it("10. What can I cook without an oven? → equipment_based with exclusion", () => {
    const q = parseSearchQuery("What can I cook without an oven?");
    expect(q.excludedEquipment).toContain("oven");
    expect(q.intent).toBe("equipment_based");
  });

  it("11. Low-calorie paneer recipes. → nutrition goal + ingredient", () => {
    const q = parseSearchQuery("Low-calorie paneer recipes.");
    expect(q.nutritionGoals).toContain("low_calorie");
    expect(q.ingredients).toContain("paneer");
  });

  it("12. Give me a Kerala-style fish curry. → kerala region + fish curry dish", () => {
    const q = parseSearchQuery("Give me a Kerala-style fish curry.");
    expect(q.region).toBe("kerala");
    expect(q.cuisine).toBe("indian");
    expect(q.dish).toBe("fish curry");
  });

  it("combination query extracts every constraint, not just the first", () => {
    const q = parseSearchQuery(
      "Give me a high-protein vegetarian South Indian breakfast under 20 minutes.",
    );
    expect(q.nutritionGoals).toContain("high_protein");
    expect(q.dietaryType).toBe("vegetarian");
    expect(q.region).toBe("south_indian");
    expect(q.mealType).toBe("breakfast");
    expect(q.maxCookingTime).toBe(20);
    expect(q.intent).toBe("combination");
  });

  it("calorie cap query extracts maxCalories", () => {
    const q = parseSearchQuery("Something under 350 calories");
    expect(q.maxCalories).toBe(350);
    expect(q.nutritionGoals).toContain("low_calorie");
  });
});

describe("dish relevance scoring", () => {
  it("ranks an exact dish match highest", () => {
    const exact = scoreDishRelevance("biryani", {
      name: "Hyderabadi Vegetable Biryani",
      description: "Fragrant layered rice",
    });
    const unrelated = scoreDishRelevance("biryani", {
      name: "Tomato Soup",
      description: "Creamy blended soup",
    });
    expect(exact.match).toBe("exact");
    expect(exact.relevance).toBeGreaterThan(60);
    expect(unrelated.relevance).toBe(0);
    expect(unrelated.match).toBe("none");
  });

  it("gives partial credit for shared dish tokens only", () => {
    const partial = scoreDishRelevance("paneer butter masala", {
      name: "Palak Paneer",
      description: "Spinach and paneer curry",
    });
    expect(partial.match).toBe("partial");
    expect(partial.relevance).toBeGreaterThan(0);
    expect(partial.relevance).toBeLessThan(78);
  });
});

/* ================================================================== */
/* BUG 1 — image generation lifecycle                                  */
/* ================================================================== */

describe("recipe-specific image prompts", () => {
  it("builds a prompt from the real dish, ingredients and method", () => {
    const prompt = buildRecipeImagePrompt({
      name: "Cheesy Tomato Egg Mix",
      description: "Scrambled eggs with tomato, melted cheese and spinach.",
      cuisine: "fusion",
      region: null,
      mealType: "breakfast",
      ingredients: [{ name: "egg" }, { name: "tomato" }, { name: "cheese" }, { name: "spinach" }, { name: "bread" }],
      dietaryTags: ["vegetarian", "contains-egg"],
      preparation: ["Heat a pan and gently scramble the eggs", "Top with cheese until melted"],
    });
    expect(prompt).toContain("Cheesy Tomato Egg Mix");
    expect(prompt).toContain("egg");
    expect(prompt).toContain("tomato");
    expect(prompt).toContain("cheese");
    expect(prompt).toContain("spinach");
    expect(prompt).toMatch(/scrambl/i);
    expect(prompt).toMatch(/photorealistic professional food photography/i);
    expect(prompt).toMatch(/no text|text, labels, watermarks/i);
  });

  it("never contradicts the recipe: vegan dishes exclude animal products", () => {
    const prompt = buildRecipeImagePrompt({
      name: "Vegetable Biryani",
      ingredients: [{ name: "rice" }, { name: "carrot" }, { name: "peas" }],
      dietaryTags: ["vegan"],
      preparation: ["Layer rice and vegetables and steam"],
    });
    expect(prompt).toMatch(/strictly vegan/i);
    expect(prompt).toMatch(/no meat/i);
  });

  it("requires a recipe name", () => {
    expect(() => buildRecipeImagePrompt({ name: "", ingredients: [] })).toThrow(RecipeImageError);
  });
});

describe("image provider calls", () => {
  const input = { name: "Cheesy Tomato Egg Mix", ingredients: [{ name: "egg" }] };

  function fakeFetch(script: Array<{ status: number; body?: unknown }>) {
    const calls: Array<{ url: string; body: string }> = [];
    let index = 0;
    const impl = vi.fn(async (url: string, init: { body?: string }) => {
      calls.push({ url: String(url), body: String(init?.body ?? "") });
      const step = script[Math.min(index++, script.length - 1)];
      return {
        ok: step.status >= 200 && step.status < 300,
        status: step.status,
        text: async () => JSON.stringify(step.body ?? {}),
        json: async () => step.body ?? {},
      } as unknown as Response;
    });
    return { impl: impl as unknown as typeof fetch, calls };
  }

  const okBody = { data: [{ b64_json: REAL_PHOTO.toString("base64") }] };

  it("refuses to call the provider without an API key", async () => {
    const { impl, calls } = fakeFetch([{ status: 200, body: okBody }]);
    await expect(generateRecipeImageBytes(input, { fetchImpl: impl })).rejects.toThrow(/not configured/i);
    expect(calls).toHaveLength(0);
  });

  it("requests a square 1024 image and returns validated bytes", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const { impl, calls } = fakeFetch([{ status: 200, body: okBody }]);
    const result = await generateRecipeImageBytes(input, { fetchImpl: impl });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain("/images/generations");
    const sent = JSON.parse(calls[0].body) as { size: string; n: number; prompt: string; model: string };
    expect(sent.size).toBe("1024x1024");
    expect(sent.n).toBe(1);
    expect(sent.prompt).toContain("Cheesy Tomato Egg Mix");
    expect(sent.model).toBeTruthy();
    expect(result.data.length).toBeGreaterThan(1024);
    expect(result.attempts).toBe(1);
  });

  it("retries rate limits with backoff, then succeeds", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const { impl, calls } = fakeFetch([
      { status: 429 },
      { status: 503 },
      { status: 200, body: okBody },
    ]);
    const result = await generateRecipeImageBytes(input, { fetchImpl: impl, maxAttempts: 3, backoffBaseMs: 1 });
    expect(result.attempts).toBe(3);
    expect(calls).toHaveLength(3);
  });

  it("fails fast on authentication errors without retrying", async () => {
    process.env.OPENAI_API_KEY = "bad-key";
    const { impl, calls } = fakeFetch([{ status: 401 }]);
    await expect(generateRecipeImageBytes(input, { fetchImpl: impl, maxAttempts: 3 })).rejects.toThrow(
      /rejected the API key/i,
    );
    expect(calls).toHaveLength(1);
  });

  it("times out and stops after the maximum attempts", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const impl = vi.fn(async () => {
      throw new Error("The operation was aborted due to timeout");
    }) as unknown as typeof fetch;
    await expect(
      generateRecipeImageBytes(input, { fetchImpl: impl, maxAttempts: 2, timeoutMs: 5, backoffBaseMs: 1 }),
    ).rejects.toThrow(/after 2 attempts/i);
    expect(impl).toHaveBeenCalledTimes(2);
  });

  it("never leaks key material in error messages", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const impl = vi.fn(async () => {
      throw new Error("invalid key sk-SECRET12345 with Bearer abc.def-123");
    }) as unknown as typeof fetch;
    await expect(
      generateRecipeImageBytes(input, { fetchImpl: impl, maxAttempts: 1 }),
    ).rejects.toThrow(/sk-\[redacted\]/);
  });
});

describe("image validation and persistent storage", () => {
  it("validates bytes by magic signature", () => {
    expect(detectImageFormat(REAL_PHOTO)).toBe("jpeg");
    expect(() => assertValidImageBytes(Buffer.alloc(10))).toThrow(/only 10 bytes/);
    expect(() => assertValidImageBytes(Buffer.alloc(4096))).toThrow(/unrecognized file signature/);
  });

  it("normalizes a real photo to square WebP", async () => {
    const normalized = await normalizeToWebp(REAL_PHOTO);
    expect(normalized.extension).toBe("webp");
    expect(detectImageFormat(normalized.data)).toBe("webp");
  }, 30_000);

  it("writes recipe-specific files locally in development", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "sk-img-"));
    process.env.RECIPE_IMAGE_STORAGE = "local";
    process.env.RECIPE_IMAGE_LOCAL_DIR = dir;
    const normalized = await normalizeToWebp(REAL_PHOTO);
    const saved = await saveRecipeImage({
      recipeName: "Cheesy Tomato Egg Mix",
      data: normalized.data,
      extension: normalized.extension,
      contentType: normalized.contentType,
    });
    expect(saved.url).toBe("/images/recipes/cheesy-tomato-egg-mix.webp");
    expect(existsSync(path.join(dir, "cheesy-tomato-egg-mix.webp"))).toBe(true);
    expect(generatedImageFilename("Cheesy Tomato Egg Mix")).toBe("cheesy-tomato-egg-mix.webp");
  }, 30_000);

  it("refuses non-persistent local storage in production without blob credentials", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const normalized = await normalizeToWebp(REAL_PHOTO);
    await expect(
      saveRecipeImage({ recipeName: "X Dish", data: normalized.data, extension: "webp" }),
    ).rejects.toThrow(/not persistent on a serverless deployment/i);
  }, 30_000);
});

describe("image job lifecycle and worker", () => {
  function loader(name: string, storedImage: string | null = null) {
    return async () => ({
      name,
      description: "test",
      cuisine: "fusion",
      region: null,
      mealType: "dinner",
      ingredients: [{ name: "egg" }],
      dietaryTags: [] as string[],
      preparation: [] as string[],
      storedImage,
    });
  }

  it("derives a terminal status instead of endless pending", () => {
    expect(deriveImageStatus(RECIPE_IMAGE_PLACEHOLDER, null)).toBe("failed");
    expect(deriveImageStatus(null, null)).toBe("failed");
    expect(deriveImageStatus("/images/recipes/x.webp", null)).toBe("completed");
    expect(deriveImageStatus(RECIPE_IMAGE_PLACEHOLDER, { status: "processing" })).toBe("processing");
  });

  it("prevents duplicate jobs for the same recipe", async () => {
    const store = createMemoryJobStore();
    const a = await store.ensureJob(7);
    const b = await store.ensureJob(7);
    expect(a.id).toBe(b.id);
    expect((await store.stats()).total).toBe(1);
  });

  it("fails pending jobs with an actionable message when no provider key exists", async () => {
    const store = createMemoryJobStore();
    await store.ensureJob(11);
    const generate = vi.fn();
    const result = await processRecipeImageJobs({ store, loadRecipe: loader("Brand New Dish"), generate: generate as never });
    expect(result.providerConfigured).toBe(false);
    expect(result.failed).toBe(1);
    expect(result.claimed).toBe(0);
    expect(generate).not.toHaveBeenCalled();
    const job = await store.getJob(11);
    expect(job?.status).toBe("failed");
    expect(job?.attempts).toBe(0);
    expect(job?.lastError).toMatch(/OPENAI_API_KEY/);
  });

  it("completes a job and persists the image, then never regenerates it", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const store = createMemoryJobStore();
    await store.ensureJob(21);
    const generate = vi.fn(async () => ({ data: REAL_PHOTO, model: "test-model", attempts: 1 }));
    const save = vi.fn(async () => ({
      url: "/images/recipes/brand-new-dish.webp",
      storage: "local" as const,
      bytes: REAL_PHOTO.length,
      contentType: "image/webp",
    }));
    const options = { store, loadRecipe: loader("Brand New Dish"), generate: generate as never, save: save as never };

    const first = await processRecipeImageJobs(options);
    expect(first.completed).toBe(1);
    const job = await store.getJob(21);
    expect(job?.status).toBe("completed");
    expect(job?.imageUrl).toBe("/images/recipes/brand-new-dish.webp");

    const second = await processRecipeImageJobs(options);
    expect(second.claimed).toBe(0);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("never spends a provider call on a curated recipe with a verified photo", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const store = createMemoryJobStore();
    await store.ensureJob(31);
    const generate = vi.fn();
    const result = await processRecipeImageJobs({
      store,
      loadRecipe: loader("Paneer Bhurji"),
      generate: generate as never,
    });
    expect(result.skippedExisting).toBe(1);
    expect(generate).not.toHaveBeenCalled();
    expect((await store.getJob(31))?.imageUrl).toBe("/images/recipes/paneer-bhurji.jpg");
  });

  it("marks storage failures as failed, never completed", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    const store = createMemoryJobStore();
    await store.ensureJob(41);
    const generate = vi.fn(async () => ({ data: REAL_PHOTO, model: "test-model", attempts: 1 }));
    const save = vi.fn(async () => {
      throw new Error("blob storage unavailable");
    });
    const result = await processRecipeImageJobs({
      store,
      loadRecipe: loader("Brand New Dish"),
      generate: generate as never,
      save: save as never,
    });
    expect(result.failed).toBe(1);
    const job = await store.getJob(41);
    expect(job?.status).toBe("failed");
    expect(job?.imageUrl).toBeNull();
    expect(job?.lastError).toMatch(/blob storage unavailable/);
  });

  it("recovers stuck processing jobs", async () => {
    const store = createMemoryJobStore();
    await store.ensureJob(51);
    await store.claimDueJobs(1);
    // Force the claim to look stale.
    const job = await store.getJob(51);
    expect(job?.status).toBe("processing");
    const reclaimed = await store.reclaimStale(0);
    expect(reclaimed).toBe(1);
    expect((await store.getJob(51))?.status).toBe("failed");
  });
});

describe("generated asset resolution", () => {
  it("accepts local and blob generated assets for the right recipe only", () => {
    expect(isGeneratedRecipeAsset("/images/recipes/cheesy-tomato-egg-mix.webp")).toBe(true);
    expect(
      isGeneratedRecipeAsset("https://shop.public.blob.vercel-storage.com/recipes/generated/cheesy-tomato-egg-mix.webp"),
    ).toBe(true);
    expect(isGeneratedRecipeAsset(RECIPE_IMAGE_PLACEHOLDER)).toBe(false);
    expect(generatedAssetMatchesRecipe("/images/recipes/cheesy-tomato-egg-mix.webp", "Cheesy Tomato Egg Mix")).toBe(true);
    expect(generatedAssetMatchesRecipe("/images/recipes/cheesy-tomato-egg-mix.webp", "Vegetable Biryani")).toBe(false);
  });

  it("serves a persisted generated webp for an AI recipe", () => {
    expect(
      resolveRecipeImage({
        name: "Cheesy Tomato Egg Mix",
        image: "/images/recipes/cheesy-tomato-egg-mix.webp",
        isAiGenerated: true,
      }),
    ).toBe("/images/recipes/cheesy-tomato-egg-mix.webp");
  });

  it("still prefers the verified curated photo over any generated file", () => {
    expect(
      resolveRecipeImage({ name: "Paneer Bhurji", image: "/images/recipes/cheesy-tomato-egg-mix.webp" }),
    ).toBe("/images/recipes/paneer-bhurji.jpg");
  });

  it("falls back to the neutral placeholder, never another dish", () => {
    expect(resolveRecipeImage({ name: "Totally Unknown Dish", image: null })).toBe(RECIPE_IMAGE_PLACEHOLDER);
    expect(isGeneratedAssetForRecipe("/images/recipes/spinach-egg-curry.webp", "Spinach and Egg Curry")).toBe(false);
    expect(isGeneratedAssetForRecipe("/images/recipes/spinach-and-egg-curry.webp", "Spinach and Egg Curry")).toBe(true);
  });
});

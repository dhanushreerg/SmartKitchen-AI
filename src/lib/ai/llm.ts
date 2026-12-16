
import { getAiApiKey, getAiBaseUrl, getLlmModel, isAiConfigured } from "@/lib/ai/config";
import { canonicalizeIngredientName, parseIngredientText } from "@/lib/ingredients/normalize";
import {
  ANIMAL_PROHIBITED_FOR_VEGAN,
  DAIRY_PROHIBITED,
  GLUTEN_PROHIBITED,
  JAIN_PROHIBITED,
  MEAT_POULTRY,
  SEAFOOD,
  evaluateDietConstraints,
  normalizeProfile,
} from "@/lib/diet/rules";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import type {
  DietProfile,
  DietType,
  GeneratedRecipe,
  MealType,
  NutritionInfo,
  ParsedSearchIntent,
} from "@/types";
import { z } from "zod";

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/* ------------------------------------------------------------------ */
/* Search intent keywords                                              */
/* ------------------------------------------------------------------ */

const DIET_KEYWORDS: Array<{ keys: string[]; value: DietType }> = [
  { keys: ["non-vegetarian", "non vegetarian", "nonveg", "non veg"], value: "non_vegetarian" as DietType },
  { keys: ["vegan", "plant-based", "plant based"], value: "vegan" as DietType },
  { keys: ["eggetarian", "eggitarian"], value: "eggetarian" as DietType },
  { keys: ["pescatarian", "pescetarian"], value: "pescatarian" as DietType },
  { keys: ["jain"], value: "jain" as DietType },
  { keys: ["vegetarian", "vegetarian", "veg"], value: "vegetarian" as DietType },
];

const MEAL_KEYWORDS: Array<{ keys: string[]; value: MealType }> = [
  { keys: ["breakfast", "morning meal"], value: "breakfast" },
  { keys: ["lunch", "midday meal"], value: "lunch" },
  { keys: ["dinner", "supper"], value: "dinner" },
  { keys: ["snack", "snacks", "quick bite"], value: "snack" },
];

const CUISINE_KEYWORDS = [
  "indian",
  "south indian",
  "north indian",
  "italian",
  "chinese",
  "mexican",
  "thai",
  "japanese",
  "korean",
  "mediterranean",
  "continental",
  "american",
  "french",
  "middle eastern",
  "greek",
  "lebanese",
  "indonesian",
  "vietnamese",
  "fusion",
];

/* ------------------------------------------------------------------ */
/* LLM provider                                                         */
/* ------------------------------------------------------------------ */

// Prevent repeated requests after the provider confirms that the account
// has exhausted its available credits. This resets when the server restarts.
let aiQuotaExhausted = false;

export async function completeJson(
  systemPrompt: string,
  userPrompt: string,
  options?: { temperature?: number },
): Promise<string | null> {
  return chatCompletion(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    { json: true, temperature: options?.temperature ?? 0 },
  );
}

async function chatCompletion(
  messages: ChatMessage[],
  options?: { temperature?: number; json?: boolean },
): Promise<string | null> {
  if (!isAiConfigured() || aiQuotaExhausted) return null;

  try {
    const res = await fetch(`${getAiBaseUrl()}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getAiApiKey()}`,
      },
      body: JSON.stringify({
        model: getLlmModel(),
        messages,
        temperature: options?.temperature ?? 0.4,
        ...(options?.json ? { response_format: { type: "json_object" } } : {}),
      }),
    });

    if (!res.ok) {
      const errorText = await res.text();

      let errorCode = "";
      try {
        const parsed = JSON.parse(errorText);
        errorCode = parsed?.error?.code ?? "";
      } catch {
        // Keep the original response text for logging.
      }

      console.error("LLM request failed:", errorText);

      if (
        errorCode === "insufficient_quota" ||
        errorCode === "credit_balance_exhausted"
      ) {
        aiQuotaExhausted = true;
        console.error(
          "AI generation paused: provider credits are exhausted. Further LLM requests are blocked until the server restarts.",
        );
      }

      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    return data.choices?.[0]?.message?.content ?? null;
  } catch (error) {
    console.error("LLM error:", error);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Search intent                                                        */
/* ------------------------------------------------------------------ */

export function parseSearchIntentFallback(query: string): ParsedSearchIntent {
  const lower = query.toLowerCase();
  const ingredients: string[] = [];

  const withMatch = lower.match(
    /(?:with|have|using|from)\s+(.+?)(?:\.|$|under|for|without|in\s+\d)/i,
  );
  const listText = withMatch?.[1] ?? lower;
  const parts = listText
    .split(/,| and | & |\/|\+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 1 && p.length < 40);

  for (const part of parts) {
    const cleaned = part
      .replace(/\b(some|fresh|my|the|a|an|few|of)\b/g, "")
      .replace(/\b(eggs|tomatoes|onions|potatoes)\b/g, (m) => m)
      .trim();

    const parsed = parseIngredientText(cleaned);
    if (parsed.canonicalName && parsed.canonicalName.length > 1) {
      ingredients.push(parsed.canonicalName);
    }
  }

  const common = [
    "egg",
    "tomato",
    "onion",
    "cheese",
    "bread",
    "potato",
    "spinach",
    "chicken",
    "rice",
    "pasta",
    "milk",
    "paneer",
    "garlic",
    "mushroom",
  ];

  for (const c of common) {
    if (lower.includes(c) && !ingredients.includes(c)) ingredients.push(c);
  }

  let diet: DietType | null = null;
  for (const d of DIET_KEYWORDS) {
    if (d.keys.some((k) => lower.includes(k))) {
      diet = d.value;
      break;
    }
  }

  let mealType: MealType | null = null;
  for (const m of MEAL_KEYWORDS) {
    if (m.keys.some((k) => lower.includes(k))) {
      mealType = m.value;
      break;
    }
  }

  let maxTime: number | null = null;
  const timeMatch = lower.match(
    /(?:under|less than|within|max(?:imum)?)\s*(\d+)\s*(?:min|minute)/,
  );
  if (timeMatch) maxTime = Number(timeMatch[1]);

  const quick = lower.includes("quick") || lower.includes("fast");
  if (quick && !maxTime) maxTime = 20;

  let cuisine: string | null = null;
  for (const c of CUISINE_KEYWORDS) {
    if (lower.includes(c)) {
      cuisine = c;
      break;
    }
  }

  const equipment: string[] = [];
  if (lower.includes("air fryer")) equipment.push("air fryer");
  if (lower.includes("microwave")) equipment.push("microwave");
  if (lower.includes("blender")) equipment.push("blender");

  let spiceLevel: number | null = null;
  if (lower.includes("spicy") || lower.includes("chili")) spiceLevel = 3;
  if (lower.includes("mild")) spiceLevel = 1;

  return {
    ingredients: [...new Set(ingredients)],
    diet,
    mealType,
    maxTime,
    cuisine,
    equipment,
    spiceLevel,
    query,
    freeTextFilters: [],
  };
}

export async function extractSearchIntent(
  query: string,
): Promise<ParsedSearchIntent> {
  const fallback = parseSearchIntentFallback(query);

  const content = await chatCompletion(
    [
      {
        role: "system",
        content:
          "Extract cooking search constraints as JSON with keys: ingredients (string[]), diet, mealType, maxTime (number|null), cuisine, equipment (string[]), spiceLevel (number|null). Use null when unknown. Canonicalize ingredient names to singular basic form.",
      },
      { role: "user", content: query },
    ],
    { json: true, temperature: 0 },
  );

  if (!content) return fallback;

  try {
    const parsed = JSON.parse(content) as Partial<ParsedSearchIntent>;

    return {
      ingredients: (parsed.ingredients ?? fallback.ingredients).map((i) =>
        canonicalizeIngredientName(String(i)),
      ),
      diet: (parsed.diet as DietType) ?? fallback.diet,
      mealType: (parsed.mealType as MealType) ?? fallback.mealType,
      maxTime: parsed.maxTime ?? fallback.maxTime,
      cuisine: parsed.cuisine ?? fallback.cuisine,
      equipment: parsed.equipment ?? fallback.equipment,
      spiceLevel: parsed.spiceLevel ?? fallback.spiceLevel,
      query,
      freeTextFilters: [],
    };
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------------ */
/* Dietary helpers                                                      */
/* ------------------------------------------------------------------ */

interface DietAwarePreferences {
  diet?: string;
  maxTime?: number;
  mealType?: string;
  cuisine?: string;
  dietProfile?: DietProfile;
  allergies?: string[];
  dislikedIngredients?: string[];
}

function dietaryRestrictionList(profile: DietProfile): string[] {
  const restrictions: string[] = [];
  const types = new Set(
    (profile.dietaryTypes ?? []).filter(
      (t) => t !== "none" && t !== "non_vegetarian",
    ),
  );

  if (types.has("vegan")) {
    restrictions.push(
      "no animal products: no meat, poultry, fish, shrimp, dairy, eggs, honey",
    );
  }

  if (types.has("vegetarian") || types.has("eggetarian")) {
    restrictions.push(
      "no meat, poultry, fish, or seafood (eggs and dairy allowed)",
    );
  }

  if (types.has("pescatarian")) {
    restrictions.push(
      "no land animals: no meat, poultry (fish, eggs, dairy allowed)",
    );
  }

  if (types.has("jain")) {
    restrictions.push(
      "no onion, no garlic, no root vegetables (no potato, carrot, radish, beet, parsnip)",
    );
  }

  const specialized = new Set(profile.specialized ?? []);

  if (specialized.has("gluten_free")) {
    restrictions.push(
      "gluten-free: no wheat, bread, pasta, flour, tortilla, pita, noodles, oats",
    );
  }

  if (specialized.has("dairy_free")) {
    restrictions.push(
      "dairy-free: no milk, cheese, cream, yogurt, butter, paneer, feta, parmesan",
    );
  }

  if (specialized.has("keto")) {
    restrictions.push("keto: keep carbs at or below 20g per serving");
  }

  return restrictions;
}

function compliantPantry(
  pantry: Array<{
    name: string;
    canonicalName: string;
    quantity: number;
    unit: string;
  }>,
  profile: DietProfile,
  allergies: string[],
  disliked: string[],
) {
  const types = new Set(
    (profile.dietaryTypes ?? []).filter(
      (t) => t !== "none" && t !== "non_vegetarian",
    ),
  );
  const special = new Set(profile.specialized ?? []);

  const allergySet = new Set(
    allergies
      .map((a) => canonicalizeIngredientName(a) || a.toLowerCase().trim())
      .filter(Boolean),
  );

  const dislikedSet = new Set(
    disliked
      .map((d) => canonicalizeIngredientName(d) || d.toLowerCase().trim())
      .filter(Boolean),
  );

  const banned = new Set<string>();

  if (types.has("vegan")) {
    ANIMAL_PROHIBITED_FOR_VEGAN.forEach((i) => banned.add(i));
  } else if (types.has("vegetarian") || types.has("eggetarian")) {
    [...MEAT_POULTRY, ...SEAFOOD].forEach((i) => banned.add(i));
  } else if (types.has("pescatarian")) {
    MEAT_POULTRY.forEach((i) => banned.add(i));
  }

  if (types.has("jain")) JAIN_PROHIBITED.forEach((i) => banned.add(i));
  if (special.has("gluten_free")) GLUTEN_PROHIBITED.forEach((i) => banned.add(i));
  if (special.has("dairy_free")) DAIRY_PROHIBITED.forEach((i) => banned.add(i));

  return pantry.filter((p) => {
    const canonical =
      canonicalizeIngredientName(p.canonicalName) ||
      p.canonicalName.toLowerCase();

    if (allergySet.has(canonical) || dislikedSet.has(canonical)) return false;
    if (banned.has(canonical)) return false;
    return true;
  });
}

function buildIngredientTags(
  profile: DietProfile,
  pantry: Array<{ canonicalName: string }>,
): string[] {
  const tags: string[] = [];
  const types = new Set(
    (profile.dietaryTypes ?? []).filter(
      (t) => t !== "none" && t !== "non_vegetarian",
    ),
  );

  if (types.has("vegan")) tags.push("vegan");
  else if (types.has("pescatarian")) tags.push("pescatarian");
  else if (types.has("eggetarian")) tags.push("eggetarian");
  else if (types.has("vegetarian")) tags.push("vegetarian");
  else tags.push("non-vegetarian");

  const special = new Set(profile.specialized ?? []);
  if (special.has("keto")) tags.push("keto", "low-carb");
  if (special.has("gluten_free")) tags.push("gluten-free");
  if (special.has("dairy_free")) tags.push("dairy-free");
  if (special.has("mediterranean")) tags.push("mediterranean");

  const goals = new Set(profile.nutritionGoals ?? []);
  if (goals.has("high_protein") || goals.has("muscle_building")) {
    tags.push("high-protein");
  }
  if (goals.has("weight_loss") || goals.has("low_calorie")) {
    tags.push("low-calorie");
  }
  if (goals.has("low_carb")) tags.push("low-carb");
  if (goals.has("low_fat")) tags.push("low-fat");
  if (goals.has("low_sugar")) tags.push("low-sugar");

  if (
    pantry.some((p) => p.canonicalName === "egg") &&
    !tags.includes("vegan")
  ) {
    tags.push("contains-egg");
  }

  return [...new Set(tags)];
}

function validateGeneratedRecipe(
  recipe: GeneratedRecipe,
  profile: DietProfile,
  allergies: string[],
  disliked: string[],
) {
  const nutrition = estimateRecipeNutrition({
    calories: recipe.nutrition?.calories,
    protein: recipe.nutrition?.protein,
    carbs: recipe.nutrition?.carbs,
    fat: recipe.nutrition?.fat,
    ingredients: recipe.ingredients.map((i) => ({
      canonicalName: i.canonicalName,
    })),
    dietaryTags: recipe.dietaryTags,
  });

  const evaluation = evaluateDietConstraints(
    {
      dietaryTags: recipe.dietaryTags,
      allergens: [],
      ingredients: recipe.ingredients.map((i) => ({
        canonicalName: i.canonicalName,
        optional: i.optional,
      })),
      nutrition,
      totalTime: recipe.totalTime,
    },
    profile,
    { allergies, dislikedIngredients: disliked },
  );

  return {
    passed: evaluation.passed,
    violations: evaluation.violations.map((v) => v.message),
    dietConstraints: dietaryRestrictionList(profile),
    nutrition,
  };
}

/* ------------------------------------------------------------------ */
/* Deterministic pantry recipe fallback                                 */
/* ------------------------------------------------------------------ */

export function generateRecipeFallback(
  pantry: Array<{
    name: string;
    canonicalName: string;
    quantity: number;
    unit: string;
  }>,
  preferences?: DietAwarePreferences,
): GeneratedRecipe {
  const profile = normalizeProfile(preferences?.dietProfile);
  const allergies = preferences?.allergies ?? [];
  const disliked = preferences?.dislikedIngredients ?? [];
  const names = pantry.map((p) => p.canonicalName);
  const has = (n: string) => names.includes(n);

  const compliant = compliantPantry(pantry, profile, allergies, disliked);
  const compliantNames = compliant.map((p) => p.canonicalName);
  const compliantHas = (n: string) => compliantNames.includes(n);

  const titleParts: string[] = [];
  if (compliantHas("cheese")) titleParts.push("Cheesy");
  if (compliantHas("tomato")) titleParts.push("Tomato");
  if (compliantHas("egg")) titleParts.push("Egg");
  if (compliantHas("spinach")) titleParts.push("Spinach");
  if (compliantHas("onion")) titleParts.push("Onion");
  if (compliantHas("bread")) titleParts.push("Toast");
  else if (compliantHas("potato")) titleParts.push("Skillet");
  else titleParts.push("Mix");

  const name =
    titleParts.length >= 2
      ? `${titleParts.slice(0, 3).join(" ")} Mix`
      : `Pantry ${titleParts[0] ?? "Special"}`;

  const ingredients = compliant.slice(0, 8).map((p) => ({
    name: p.name,
    canonicalName: p.canonicalName,
    quantity: Math.max(0.5, Math.min(p.quantity, p.quantity)),
    unit: p.unit,
    optional: false,
    available: true,
  }));

  const restrictions = dietaryRestrictionList(profile);
  const profiles = normalizeProfile(preferences?.dietProfile);
  const types = new Set((profiles.dietaryTypes ?? []).filter((t) => t !== "none"));
  const dairyFree = (profiles.specialized ?? []).includes("dairy_free");
  const vegan = types.has("vegan");

  if (!compliantHas("salt")) {
    ingredients.push({
      name: "salt",
      canonicalName: "salt",
      quantity: 1,
      unit: "tsp",
      optional: true,
      available: false,
    });
  }

  if (!compliantHas("oil") && !(dairyFree ? false : compliantHas("butter") || vegan)) {
    // Oil will be added as a staple below when it is not already available.
  }

  if (!compliantHas("oil")) {
    ingredients.push({
      name: "oil",
      canonicalName: "oil",
      quantity: 1,
      unit: "tbsp",
      optional: false,
      available: false,
    });
  }

  const instructions = [
    "Wash all fresh vegetables under running water. Peel the onion if using it, remove any damaged parts, and chop the vegetables into small, evenly sized pieces so they cook at approximately the same rate.",
    "Measure the ingredients before starting. If using eggs, crack them into a bowl and beat with a fork for about 30 seconds until the yolks and whites are combined. Keep the prepared ingredients within reach.",
    "Place a frying pan on the stove over medium heat for approximately 1 minute. Add 1 tablespoon of oil and allow it to warm for 20 to 30 seconds. The oil should look slightly glossy but should not smoke.",
    compliantHas("onion")
      ? "Add the chopped onion to the pan. Stir every 20 to 30 seconds for approximately 3 to 4 minutes, until it becomes soft and translucent. Add the remaining chopped vegetables and cook for another 4 to 5 minutes, stirring occasionally."
      : "Add the chopped vegetables to the heated pan. Stir every 30 seconds and cook for approximately 4 to 6 minutes, until they soften and can be pierced easily with a fork.",
    compliantHas("egg")
      ? "Reduce the heat to medium-low. Pour the beaten eggs evenly into the pan. Gently stir for scrambled eggs or allow them to set for an omelette. Cook for approximately 2 to 4 minutes, until the eggs are fully set and no liquid egg remains."
      : "Add the prepared ingredients to the vegetables. Stir gently for 2 to 3 minutes so they are evenly combined and heated through. Avoid letting the ingredients stick to the bottom of the pan.",
    compliantHas("cheese")
      ? "Sprinkle the measured cheese evenly over the mixture. Cover the pan and cook on low heat for 1 to 2 minutes, until the cheese melts. Turn off the heat once melted."
      : "Add salt and any available seasonings gradually. Taste a small portion and adjust the seasoning. Cook for another 30 seconds while stirring.",
    compliantHas("bread")
      ? "Toast the bread separately until golden and lightly crisp. Place the cooked mixture on top of the toast and serve immediately."
      : "Turn off the stove. Transfer the finished mixture to a serving plate. Allow it to cool for approximately 1 minute before serving.",
  ];

  const missingIngredients = ingredients
    .filter((i) => !i.available && !i.optional)
    .map((i) => i.name);

  const dietaryTags = buildIngredientTags(
    profiles,
    compliant.map((p) => ({ canonicalName: p.canonicalName })),
  );

  const restrictionSummary = restrictions.join("; ");

  return {
    name,
    description: `An AI-crafted recipe designed around your current pantry: ${(compliant.length > 0 ? compliant : pantry)
      .map((p) => p.canonicalName)
      .slice(0, 5)
      .join(", ")}.`,
    whyCreated:
      `Existing recipe matches were limited for this pantry mix. SmartKitchen generated a dish adapted to your ${(profiles.dietaryTypes ?? ["none"]).join(", ")} preferences so you can cook now.${restrictionSummary ? ` Restrictions applied: ${restrictionSummary}` : ""}`,
    cuisine: compliantHas("paneer") ? "indian" : "fusion",
    mealType: (preferences?.mealType as GeneratedRecipe["mealType"]) || "lunch",
    difficulty: "easy",
    preparationTime: 8,
    cookingTime: 12,
    totalTime: 20,
    servings: 2,
    dietaryTags,
    equipment: ["stove"],
    ingredients,
    instructions,
    missingIngredients,
    substitutions: missingIngredients.map((m) => ({
      original: m,
      substitute: m === "oil" ? "butter" : "skip if needed",
      note: "Use what you have on hand.",
    })),
    nutrition: { calories: 320, protein: 16, carbs: 22, fat: 18 },
  };
}

/* ------------------------------------------------------------------ */
/* AI pantry recipe generation                                          */
/* ------------------------------------------------------------------ */

export interface DietAwareGeneratePreferences {
  diet?: string;
  maxTime?: number;
  mealType?: string;
  cuisine?: string;
  dietProfile?: DietProfile;
  allergies?: string[];
  dislikedIngredients?: string[];
}

export interface GenerateResult {
  recipe: GeneratedRecipe;
  validation: {
    passed: boolean;
    violations: string[];
    dietConstraints: string[];
    nutrition: {
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      fiber: number;
      sugar: number;
      estimatedFiberSugar?: boolean;
      source?: string;
    };
  };
}

export async function generateRecipeFromPantry(
  pantry: Array<{
    name: string;
    canonicalName: string;
    quantity: number;
    unit: string;
  }>,
  preferences?: DietAwareGeneratePreferences,
): Promise<GenerateResult> {
  const profile = normalizeProfile(preferences?.dietProfile);
  const allergies = preferences?.allergies ?? [];
  const disliked = preferences?.dislikedIngredients ?? [];
  const restrictions = dietaryRestrictionList(profile);
  const goals = (profile.nutritionGoals ?? []).map((g) => g.replace(/_/g, " "));

  const fallback = generateRecipeFallback(pantry, preferences);
  const fallbackValidation = validateGeneratedRecipe(
    fallback,
    profile,
    allergies,
    disliked,
  );

  const prompt = (retryStrict: boolean) => {
    const base = `You are SmartKitchen AI recipe generator. Create ONE practical recipe using mostly the given pantry ingredients. Respond as JSON with keys: name, description, whyCreated, cuisine, mealType, difficulty, preparationTime, cookingTime, totalTime, servings, dietaryTags, equipment, ingredients (array of {name, canonicalName, quantity, unit, optional, available}), instructions (string[]), missingIngredients (string[]), substitutions (array of {original, substitute, note}), nutrition ({calories, protein, carbs, fat}). HARD DIETARY RESTRICTIONS (never violate): ${restrictions.join(" | ") || "none"}. User goals: ${goals.join(", ") || "none"}. Allergens to avoid: ${allergies.join(", ") || "none"}. Disliked ingredients: ${disliked.join(", ") || "none"}. Only mark available=true for pantry items and only name ingredients allowed by the restrictions above.`;

    if (retryStrict) {
      return `${base} — CRITICAL: your previous attempt violated dietary restrictions. Re-check every ingredient against the restrictions and goals and return a fully compliant recipe.`;
    }

    return base;
  };

  const parse = (content: string): GeneratedRecipe | null => {
    try {
      const parsed = JSON.parse(content) as GeneratedRecipe & {
        servings?: number;
      };

      if (!parsed.name || !parsed.ingredients?.length || !parsed.instructions?.length) {
        return null;
      }

      return {
        ...fallback,
        ...parsed,
        servings: parsed.servings ?? fallback.servings,
        dietaryTags: Array.isArray(parsed.dietaryTags)
          ? parsed.dietaryTags
          : fallback.dietaryTags,
        ingredients: parsed.ingredients.map((i) => ({
          ...i,
          canonicalName: canonicalizeIngredientName(i.canonicalName || i.name),
        })),
        instructions: parsed.instructions.map((s) => String(s)),
        missingIngredients: Array.isArray(parsed.missingIngredients)
          ? parsed.missingIngredients
          : fallback.missingIngredients,
        substitutions: Array.isArray(parsed.substitutions)
          ? parsed.substitutions
          : fallback.substitutions,
        nutrition: parsed.nutrition ?? fallback.nutrition,
      };
    } catch {
      return null;
    }
  };

  const validate = (recipe: GeneratedRecipe) =>
    validateGeneratedRecipe(recipe, profile, allergies, disliked);

  const content = await chatCompletion(
    [
      { role: "system", content: prompt(false) },
      {
        role: "user",
        content: JSON.stringify({ pantry, preferences }),
      },
    ],
    { json: true, temperature: 0.6 },
  );

  if (content) {
    const parsed = parse(content);

    if (parsed) {
      const validation = validate(parsed);

      if (validation.passed) {
        return { recipe: parsed, validation };
      }

      const retryContent = await chatCompletion(
        [
          { role: "system", content: prompt(true) },
          {
            role: "user",
            content: `Pantry: ${JSON.stringify(pantry)}. Restrictions: ${restrictions.join(" | ")}. Allergies: ${allergies.join(", ")}. Produce a fully compliant recipe.`,
          },
        ],
        { json: true, temperature: 0.3 },
      );

      if (retryContent) {
        const retryParsed = parse(retryContent);

        if (retryParsed) {
          const retryValidation = validate(retryParsed);

          if (retryValidation.passed) {
            return { recipe: retryParsed, validation: retryValidation };
          }
        }
      }

      return { recipe: fallback, validation: fallbackValidation };
    }
  }

  return { recipe: fallback, validation: fallbackValidation };
}

/* ------------------------------------------------------------------ */
/* AI explanation                                                       */
/* ------------------------------------------------------------------ */

export async function generateExplanationWithLlm(
  structuredExplanation: string,
  scoreData: unknown,
): Promise<string> {
  const content = await chatCompletion(
    [
      {
        role: "system",
        content:
          "Rewrite the recipe recommendation explanation in one warm, clear paragraph. Do not invent facts. Use only the provided structured data. Keep under 80 words.",
      },
      {
        role: "user",
        content: JSON.stringify({ structuredExplanation, scoreData }),
      },
    ],
    { temperature: 0.3 },
  );

  return content?.trim() || structuredExplanation;
}

/* ------------------------------------------------------------------ */
/* Kitchen assistant                                                    */
/* ------------------------------------------------------------------ */

export async function chatWithKitchenAssistant(input: {
  message: string;
  pantry: Array<{ name: string; quantity: number; unit: string }>;
  topRecipes?: Array<{
    name: string;
    score: number;
    totalTime: number;
    missing: number;
  }>;
  currentRecipe?: { name: string; missing?: string[] } | null;
}): Promise<string> {
  const pantryText =
    input.pantry.length > 0
      ? input.pantry.map((p) => `${p.name} (${p.quantity} ${p.unit})`).join(", ")
      : "empty pantry";

  const recipeText =
    input.topRecipes
      ?.slice(0, 5)
      .map(
        (r) =>
          `${r.name} (score ${Math.round(r.score)}, ${r.totalTime} min, missing ${r.missing})`,
      )
      .join("; ") || "no ranked recipes";

  const fallback = () => {
    const msg = input.message.toLowerCase();

    if (msg.includes("what can i make") || msg.includes("what can i cook")) {
      const ready = input.topRecipes?.filter((r) => r.missing === 0) ?? [];

      return `You currently have ${pantryText}. I found ${input.topRecipes?.length ?? 0} recipes, and ${ready.length} require no additional ingredients.${ready[0] ? ` Top ready recipe: ${ready[0].name}.` : ""}`;
    }

    if (msg.includes("fastest") || msg.includes("quick")) {
      const fastest = [...(input.topRecipes ?? [])].sort(
        (a, b) => a.totalTime - b.totalTime,
      )[0];

      return fastest
        ? `The fastest strong match is ${fastest.name} at about ${fastest.totalTime} minutes (score ${Math.round(fastest.score)}).`
        : "Add a few ingredients to your pantry and I can find quick recipes.";
    }

    if (
      msg.includes("don't have") ||
      msg.includes("dont have") ||
      msg.includes("substitute")
    ) {
      return input.currentRecipe
        ? `For ${input.currentRecipe.name}, open Find Substitutes on the recipe page for contextual alternatives based on this dish.`
        : "Tell me which recipe and missing ingredient, and I'll suggest contextual substitutes.";
    }

    return `I can help with pantry-based recipe matching, substitutions, and waste-reducing picks. Your pantry: ${pantryText}. Top matches: ${recipeText}.`;
  };

  const content = await chatCompletion(
    [
      {
        role: "system",
        content: `You are SmartKitchen AI assistant. Use ONLY the provided pantry and recipe facts. Be concise and practical. Never invent match percentages. Pantry: ${pantryText}. Recipes: ${recipeText}. Current recipe: ${input.currentRecipe?.name ?? "none"}.`,
      },
      { role: "user", content: input.message },
    ],
    { temperature: 0.4 },
  );

  return content?.trim() || fallback();
}

/* ------------------------------------------------------------------ */
/* Dish-specific recipe generation                                      */
/* ------------------------------------------------------------------ */

export interface DishGenerationRequest {
  dish: string;
  cuisine?: string | null;
  region?: string | null;
  mealType?: string | null;
  maxCookingTime?: number | null;
  servings?: number;
  dietaryType?: string | null;
  nutritionGoals?: string[];
  excludedIngredients?: string[];
  allergies?: string[];
  dietProfile?: DietProfile;
  notes?: string;
}

export interface DishGenerationResult {
  recipe: GeneratedRecipe;
  validation: {
    passed: boolean;
    violations: string[];
    dietConstraints: string[];
    nutrition: NutritionInfo;
  };
}

const DISH_RECIPE_SCHEMA = z.object({
  name: z.string().min(2).max(140),
  description: z.string().min(10).max(600),
  cuisine: z.string().min(2).max(60),
  region: z.string().max(60).nullable().optional(),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "dessert"]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  preparationTime: z.number().int().min(1).max(240),
  cookingTime: z.number().int().min(0).max(480),
  servings: z.number().int().min(1).max(12),
  dietaryTags: z.array(z.string()).default([]),
  allergens: z.array(z.string()).default([]),
  equipment: z.array(z.string()).default([]),
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1),
        quantity: z.number().positive(),
        unit: z.string().min(1),
        optional: z.boolean().optional(),
      }),
    )
    .min(3)
    .max(30),
  instructions: z.array(z.string().min(10)).min(3).max(20),
  nutrition: z
    .object({
      calories: z.number().min(0).max(3000),
      protein: z.number().min(0).max(400),
      carbs: z.number().min(0).max(600),
      fat: z.number().min(0).max(400),
      fiber: z.number().min(0).max(120).optional(),
      sugar: z.number().min(0).max(200).optional(),
      sodium: z.number().min(0).max(6000).optional(),
    })
    .optional(),
});

export async function generateRecipeForDish(
  request: DishGenerationRequest,
): Promise<DishGenerationResult | null> {
  if (!isAiConfigured()) return null;

  const profile = normalizeProfile(request.dietProfile);
  const restrictions = dietaryRestrictionList(profile);
  const allergies = request.allergies ?? [];
  const excluded = request.excludedIngredients ?? [];

  const system = [
    `You are SmartKitchen AI's recipe author. Write ONE authentic, cookable recipe for exactly this dish: "${request.dish}".`,
    request.cuisine || request.region
      ? `Cuisine/region: ${[request.cuisine, request.region].filter(Boolean).join(" / ")}.`
      : "",
    request.mealType ? `Meal type: ${request.mealType}.` : "",
    request.maxCookingTime
      ? `Total time must not exceed ${request.maxCookingTime} minutes.`
      : "",
    request.servings ? `Serves ${request.servings}.` : "",
    restrictions.length ? `HARD dietary rules: ${restrictions.join(" | ")}.` : "",
    allergies.length ? `HARD allergen exclusions: ${allergies.join(", ")}.` : "",
    excluded.length ? `Never include: ${excluded.join(", ")}.` : "",
    request.nutritionGoals?.length
      ? `Nutrition goals: ${request.nutritionGoals.join(", ")}.`
      : "",
    `Respond ONLY with JSON matching: name, description, cuisine, region, mealType, difficulty, preparationTime, cookingTime, servings, dietaryTags[], allergens[], equipment[], ingredients[{name, quantity, unit, optional}], instructions[], nutrition{calories, protein, carbs, fat, fiber, sugar, sodium}.`,
    "Use real, specific ingredient quantities. Do not invent the dish, do not substitute a different recipe, and do not include text outside the JSON.",
  ]
    .filter(Boolean)
    .join(" ");

  const content = await completeJson(
    system,
    JSON.stringify({ dish: request.dish, notes: request.notes ?? null }),
    { temperature: 0.35 },
  );

  if (!content) return null;

  let parsedJson: unknown;

  try {
    parsedJson = JSON.parse(content);
  } catch {
    return null;
  }

  const validated = DISH_RECIPE_SCHEMA.safeParse(parsedJson);
  if (!validated.success) return null;

  const dish = validated.data;

  const recipe: GeneratedRecipe = {
    name: dish.name,
    description: dish.description,
    image: undefined,
    whyCreated: `You asked for "${request.dish}" and SmartKitchen's catalog did not contain a suitable match, so this recipe was generated for you.`,
    cuisine: dish.cuisine,
    region: dish.region ?? null,
    mealType: dish.mealType as GeneratedRecipe["mealType"],
    difficulty: dish.difficulty,
    preparationTime: dish.preparationTime,
    cookingTime: dish.cookingTime,
    totalTime: dish.preparationTime + dish.cookingTime,
    servings: dish.servings,
    dietaryTags: dish.dietaryTags,
    equipment: dish.equipment,
    ingredients: dish.ingredients.map((i) => ({
      name: i.name,
      canonicalName: canonicalizeIngredientName(i.name) || i.name.toLowerCase(),
      quantity: i.quantity,
      unit: i.unit,
      optional: i.optional ?? false,
      available: false,
    })),
    instructions: dish.instructions,
    missingIngredients: [],
    substitutions: [],
    nutrition: {
      calories: dish.nutrition?.calories,
      protein: dish.nutrition?.protein,
      carbs: dish.nutrition?.carbs,
      fat: dish.nutrition?.fat,
    },
  };

  const validation = validateGeneratedRecipe(
    recipe,
    profile,
    allergies,
    excluded,
  );

  if (!validation.passed) return null;

  return {
    recipe: {
      ...recipe,
      nutrition: {
        ...recipe.nutrition,
        fiber: dish.nutrition?.fiber,
        sugar: dish.nutrition?.sugar,
        sodium: dish.nutrition?.sodium,
      },
    },
    validation: {
      ...validation,
      nutrition: validation.nutrition as NutritionInfo,
    },
  };
}

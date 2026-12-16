import { INDIAN_REGIONAL_RECIPES } from "@/lib/recipes/indian-regional-seed";
import { SEED_RECIPES } from "@/db/seed-data";
import { INGREDIENT_SYNONYMS } from "@/lib/ingredients/synonyms";
import { canonicalizeIngredientName } from "@/lib/ingredients/normalize";
import { z } from "zod";

/**
 * Natural-language recipe query understanding.
 *
 * The previous parser split the raw sentence on separators and fed every chunk
 * to the ingredient normalizer, so "how to make biryani" became one bogus
 * ingredient. This module classifies intent first, extracts a *dish* separately
 * from *ingredients*, and only accepts an ingredient when the token exists in a
 * real ingredient vocabulary — a whole sentence can never qualify.
 */

export const SEARCH_INTENTS = [
  "specific_dish",
  "ingredient_based",
  "nutrition_based",
  "cuisine_based",
  "time_based",
  "diet_restriction",
  "equipment_based",
  "combination",
  "general",
] as const;

export type SearchIntent = (typeof SEARCH_INTENTS)[number];

export const StructuredQuerySchema = z.object({
  intent: z.enum(SEARCH_INTENTS),
  rawQuery: z.string(),
  /** The dish the user asked for, e.g. "biryani" — never a sentence. */
  dish: z.string().nullable(),
  dishVariants: z.array(z.string()).default([]),
  ingredients: z.array(z.string()).default([]),
  excludedIngredients: z.array(z.string()).default([]),
  dietaryType: z.string().nullable(),
  nutritionGoals: z.array(z.string()).default([]),
  minProteinG: z.number().nullable(),
  maxCalories: z.number().nullable(),
  cuisine: z.string().nullable(),
  region: z.string().nullable(),
  mealType: z.string().nullable(),
  maxCookingTime: z.number().nullable(),
  equipment: z.array(z.string()).default([]),
  excludedEquipment: z.array(z.string()).default([]),
  spiceLevel: z.number().nullable(),
  sortBy: z.enum(["smart_match", "relevance", "fastest", "protein", "calories"]).default("smart_match"),
  requiresRecipeGeneration: z.boolean().default(false),
  /** True when an AI provider could refine the parse (informational only). */
  aiAssisted: z.boolean().default(false),
});

export type StructuredQuery = z.infer<typeof StructuredQuerySchema>;

/* ------------------------------------------------------------------ */
/* Vocabularies                                                        */
/* ------------------------------------------------------------------ */

/** Real ingredient vocabulary — the guard that stops sentences becoming ingredients. */
const INGREDIENT_VOCABULARY: Set<string> = (() => {
  const words = new Set<string>();
  for (const [alias, canonical] of Object.entries(INGREDIENT_SYNONYMS)) {
    words.add(alias.toLowerCase());
    words.add(canonical.toLowerCase());
  }
  for (const extra of [
    "ragi", "semolina", "sooji", "besan", "gram flour", "rice flour", "basmati", "ghee",
    "curd", "buttermilk", "coconut milk", "coconut", "peanut", "peanuts", "cashew",
    "coriander", "cilantro", "mint", "curry leaves", "mustard seeds", "cumin seeds",
    "turmeric", "chilli", "chili", "green chilli", "red chilli", "capsicum", "brinjal",
    "aubergine", "eggplant", "bottle gourd", "ridge gourd", "yam", "sweet potato",
    "sprouts", "moong", "chana", "rajma", "kidney beans", "black beans", "soy chunks",
    "tofu", "tempeh", "seitan", "quinoa", "millet", "oats", "barley", "bread", "bun",
    "pav", "noodles", "macaroni", "penne", "spaghetti", "lasagne", "tortilla",
    "mushroom", "zucchini", "broccoli", "cauliflower", "cabbage", "lettuce", "kale",
    "beans", "peas", "corn", "olive", "avocado", "banana", "apple", "mango", "papaya",
    "dates", "jaggery", "honey", "maple syrup", "sugar", "salt", "water", "ice",
    "vinegar", "soy sauce", "ketchup", "mayonnaise", "mustard", "tahini", "salsa",
  ]) {
    words.add(extra);
  }
  return words;
})();

/** Known dish phrases: catalog names + common dishes that may not be seeded yet. */
const DISH_LEXICON: string[] = (() => {
  const dishes = new Set<string>();
  for (const recipe of [...SEED_RECIPES, ...INDIAN_REGIONAL_RECIPES]) {
    dishes.add(recipe.name.toLowerCase());
  }
  for (const extra of [
    "biryani", "hyderabadi biryani", "chicken biryani", "vegetable biryani", "egg biryani",
    "kolkata biryani", "dosa", "masala dosa", "neer dosa", "idli", "sambar", "rasam",
    "vada", "medu vada", "samosa", "pav bhaji", "bhaji", "chole", "chole bhature",
    "rajma", "rajma chawal", "dal makhani", "dal tadka", "khichdi", "pulao",
    "vegetable pulao", "peas pulao", "palak paneer", "paneer butter masala",
    "paneer tikka", "paneer tikka masala", "paneer bhurji", "paneer curry",
    "butter chicken", "chicken curry", "chicken tikka", "chicken tikka masala",
    "chicken 65", "chicken korma", "kadai paneer", "malai kofta", "kofta",
    "aloo gobi", "aloo matar", "bhindi masala", "okra curry", "mixed vegetable curry",
    "veg curry", "vegetable curry", "fish curry", "fish fry", "prawn curry",
    "egg curry", "egg bhurji", "omelette", "masala omelette", "sandwich",
    "grilled sandwich", "burger", "pizza", "pasta", "mac and cheese", "lasagna",
    "noodles", "fried rice", "schezwan noodles", "manchurian", "vegetable manchurian",
    "gobi manchurian", "chilli chicken", "fried chicken", "tandoori chicken",
    "soup", "tomato soup", "salad", "smoothie", "pancake", "waffle", "french toast",
    "upma", "poha", "pongal", "ven pongal", "adai", "uttapam", "appam", "puttu",
    "idiyappam", "thoran", "avial", "kootu", "poriyal", "bisi bele bath", "ragi mudde",
    "akki rotti", "ragi rotti", "pesarattu", "pulihora", "gutti vankaya", "mirchi bajji",
    "dhokla", "khandvi", "thepla", "kadhi", "kadhi pakora", "baingan bharta",
    "stir fry", "curry", "korma", "masala", "tawa fry", "sukka", "chettinad chicken",
    "pepper chicken", "tacos", "burrito", "quesadilla", "enchilada", "ramen", "sushi",
    "pad thai", "risotto", "paella", "shakshuka", "frittata", "quiche", "brownie",
    "cake", "cookie", "kheer", "payasam", "halwa", "gulab jamun", "ladoo", "barfi",
    "ice cream", "lassi", "chaas", "masala chai", "filter coffee",
  ]) {
    dishes.add(extra);
  }
  // Longest first so "hyderabadi chicken biryani" beats "biryani".
  return [...dishes].sort((a, b) => b.length - a.length);
})();

const CATALOG_DISH_NAMES = new Set(
  [...SEED_RECIPES, ...INDIAN_REGIONAL_RECIPES].map((r) => r.name.toLowerCase()),
);

/* ------------------------------------------------------------------ */
/* Query normalization                                                 */
/* ------------------------------------------------------------------ */

const NOISE_PATTERNS: RegExp[] = [
  /\bhow (do|can|to)\s+(i|we|you)?\s*(make|cook|prepare)\b/gi,
  /\bhow to (make|cook|prepare)\b/gi,
  /\b(what|which)\s+(can|could|should)\s+(i|we)\s+(make|cook|prepare)\b/gi,
  /\bwhat (can|could) i (make|cook)\b/gi,
  /\b(give|show|tell|suggest|recommend|find)\s+(me|us|some)?\b/gi,
  /\bi (want|need|would like|am looking for|feel like)\b/gi,
  /\b(recipes?|recipe|dishes?|dish|ideas?|options?)\s+(for|with|using|that)\b/gi,
  /\b(recipes?|dishes?|ideas?)\b/gi,
  /\b(something|anything|some)\b/gi,
  /\bplease\b/gi,
  /\bauthentic\b/gi,
  /\btraditional\b/gi,
  /\bstyle\b/gi,
];

export function stripNoise(text: string): string {
  let out = text;
  for (const pattern of NOISE_PATTERNS) out = out.replace(pattern, " ");
  // Punctuation must not glue onto dish words ("biryani?" -> "biryani"),
  // otherwise phrase matching silently fails.
  out = out.replace(/[?.!,;:]/g, " ");
  return out.replace(/\s+/g, " ").trim();
}

/** Does this token group actually look like an ingredient we know? */
export function isKnownIngredient(candidate: string): boolean {
  const cleaned = candidate.trim().toLowerCase();
  if (!cleaned || cleaned.length > 28) return false;
  if (/\b(how|make|cook|give|want|need|show|recipe|something|anything|please|under|within|minutes|minute|min)\b/.test(cleaned)) {
    return false;
  }
  const words = cleaned.split(/\s+/);
  if (words.length > 4) return false;
  if (INGREDIENT_VOCABULARY.has(cleaned)) return true;
  // Every word must be a known ingredient word (handles "green peas", "soy sauce").
  return words.length > 0 && words.every((w) => INGREDIENT_VOCABULARY.has(w));
}

/** Find the longest known dish phrase inside the cleaned query. */
export function extractDish(cleanedQuery: string, rawQuery: string): { dish: string | null; variants: string[] } {
  // Normalize both forms so punctuation or leftover noise cannot hide a dish.
  const normalizedRaw = rawQuery.toLowerCase().replace(/[?.!,;:]/g, " ").replace(/\s+/g, " ");
  const hay = ` ${cleanedQuery.toLowerCase()} ${normalizedRaw} `;
  let dish: string | null = null;
  for (const candidate of DISH_LEXICON) {
    if (hay.includes(` ${candidate} `)) {
      dish = candidate;
      break;
    }
  }
  if (!dish) return { dish: null, variants: [] };

  // Collect sibling variations that exist in the catalog (e.g. other biryanis).
  const head = dish.split(" ").slice(-1)[0];
  const variants = [...CATALOG_DISH_NAMES]
    .filter((name) => name.includes(head) && name !== dish)
    .slice(0, 5);
  return { dish, variants };
}

/** Extract ingredients mentioned via "with / have / using" or a comma list. */
export function extractIngredients(cleanedQuery: string, rawQuery: string): string[] {
  const lower = rawQuery.toLowerCase();
  const found = new Set<string>();

  const listPatterns = [
    /(?:with|using|from|left|available)\s+([a-z0-9 ,&+]+)/gi,
    /(?:i have|i only have|we have|got)\s+([a-z0-9 ,&+]+)/gi,
  ];

  const chunks: string[] = [];
  for (const pattern of listPatterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(lower)) !== null) {
      chunks.push(match[1]);
    }
  }
  // A bare comma-separated list is also an ingredient list.
  if (/,/.test(cleanedQuery)) chunks.push(cleanedQuery);

  for (const chunk of chunks) {
    const pieces = chunk
      .split(/,|\band\b|&|\+|\./)
      .map((p) => p.replace(/\b(some|fresh|few|a|an|the|of|my|leftover|left)\b/g, "").trim())
      .filter(Boolean);
    for (const piece of pieces) {
      // Trim trailing constraint words ("tomatoes under 20 minutes" → "tomatoes").
      const trimmed = piece
        .replace(/\b(under|within|less than|for|that|which|fits|matching|minutes?|mins?|min|calories|kcal|protein|grams?|g)\b.*$/i, "")
        .trim();
      if (trimmed && isKnownIngredient(trimmed)) {
        found.add(canonicalizeIngredientName(trimmed) || trimmed);
      }
    }
  }

  // Direct mentions of vocabulary ingredients anywhere in the query.
  for (const word of INGREDIENT_VOCABULARY) {
    if (word.length < 3) continue;
    const re = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(lower) && !isPartOfDishPhrase(word, lower)) {
      found.add(canonicalizeIngredientName(word) || word);
    }
  }

  return [...found].slice(0, 12);
}

/** Avoid pulling "rice" out of "fried rice" when the user named a dish. */
function isPartOfDishPhrase(word: string, lowerQuery: string): boolean {
  return DISH_LEXICON.some(
    (dish) => dish.includes(word) && dish !== word && lowerQuery.includes(dish),
  );
}

function extractExclusions(rawQuery: string): string[] {
  const lower = rawQuery.toLowerCase();
  const excluded: string[] = [];
  const patterns = [
    /without\s+([a-z0-9 ,&]+)/gi,
    /\bno\s+([a-z0-9 ,&]+)/gi,
    /avoid\s+([a-z0-9 ,&]+)/gi,
    /except\s+([a-z0-9 ,&]+)/gi,
    /(never|don't|do not)\s+use\s+([a-z0-9 ,&]+)/gi,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(lower)) !== null) {
      const group = match[2] ?? match[1] ?? "";
      for (const piece of group.split(/,|\bor\b|\band\b|&/)) {
        const trimmed = piece.trim();
        if (trimmed && isKnownIngredient(trimmed)) {
          excluded.push(canonicalizeIngredientName(trimmed) || trimmed);
        }
      }
    }
  }
  return [...new Set(excluded)];
}

const DIET_KEYWORDS: Array<{ keys: RegExp; value: string }> = [
  { keys: /\bvegan\b/i, value: "vegan" },
  { keys: /\bvegetarian\b|\bveg\b(?!\s*burger)/i, value: "vegetarian" },
  { keys: /\beggetarian\b/i, value: "eggetarian" },
  { keys: /\bpescatarian\b/i, value: "pescatarian" },
  { keys: /\bjain\b/i, value: "jain" },
  { keys: /\bnon[- ]?veg(etarian)?\b/i, value: "non_vegetarian" },
];

const GOAL_KEYWORDS: Array<{ keys: RegExp; value: string }> = [
  { keys: /\bhigh[- ]?protein\b|\bprotein[- ]rich\b|\bmore protein\b|\bprotein packed\b/i, value: "high_protein" },
  { keys: /\bmuscle (building|gain)\b|\bbulking\b/i, value: "muscle_building" },
  { keys: /\bweight loss\b|\bfat loss\b|\bslimming\b|\bdieting\b/i, value: "weight_loss" },
  { keys: /\blow[- ]?cal(orie)?s?\b|\blight\b|\bunder \d{3} calories\b/i, value: "low_calorie" },
  { keys: /\blow[- ]?carb(s|ohydrate)?s?\b/i, value: "low_carb" },
  { keys: /\bketo(genic)?\b/i, value: "keto" },
  { keys: /\blow[- ]?fat\b/i, value: "low_fat" },
  { keys: /\blow[- ]?sugar\b|\bno sugar\b|\bsugar[- ]free\b/i, value: "low_sugar" },
  { keys: /\bgluten[- ]?free\b|\bceliac\b/i, value: "gluten_free" },
  { keys: /\bdairy[- ]?free\b|\blactose[- ]?(free|intolerant)?\b/i, value: "dairy_free" },
  { keys: /\bmediterranean\b/i, value: "mediterranean" },
];

const CUISINE_KEYWORDS: Array<{ keys: RegExp; cuisine: string; region?: string }> = [
  { keys: /\bsouth indian\b/i, cuisine: "indian", region: "south_indian" },
  { keys: /\bnorth indian\b/i, cuisine: "indian", region: "north_indian" },
  { keys: /\bkarnataka\b|\bbangalore\b|\bmangalore\b/i, cuisine: "indian", region: "karnataka" },
  { keys: /\bandhra\b/i, cuisine: "indian", region: "andhra" },
  { keys: /\btelangana\b|\bhyderabadi\b/i, cuisine: "indian", region: "telangana" },
  { keys: /\btamil\b|\bchettinad\b|\bchennai\b/i, cuisine: "indian", region: "tamil" },
  { keys: /\bkerala\b|\bmalabar\b/i, cuisine: "indian", region: "kerala" },
  { keys: /\bmaharashtrian\b|\bpune\b|\bmumbai\b/i, cuisine: "indian", region: "maharashtrian" },
  { keys: /\bbengali\b|\bkolkata\b/i, cuisine: "indian", region: "bengali" },
  { keys: /\bgujarati\b/i, cuisine: "indian", region: "gujarati" },
  { keys: /\bpunjabi\b/i, cuisine: "indian", region: "punjabi" },
  { keys: /\brajasthani\b/i, cuisine: "indian", region: "rajasthani" },
  { keys: /\bindo[- ]?chinese\b/i, cuisine: "indo-chinese", region: "indo_chinese" },
  { keys: /\bdesi\b|\bindian\b/i, cuisine: "indian" },
  { keys: /\bitalian\b/i, cuisine: "italian" },
  { keys: /\bmexican\b/i, cuisine: "mexican" },
  { keys: /\bamerican\b/i, cuisine: "american" },
  { keys: /\basian\b|\bthai\b|\bchinese\b/i, cuisine: "asian" },
  { keys: /\bmediterranean\b|\bgreek\b/i, cuisine: "mediterranean" },
  { keys: /\bcontinental\b/i, cuisine: "continental" },
];

const MEAL_KEYWORDS: Array<{ keys: RegExp; value: string }> = [
  { keys: /\bbreakfast\b|\bbrunch\b/i, value: "breakfast" },
  { keys: /\blunch\b/i, value: "lunch" },
  { keys: /\bdinner\b|\bsupper\b/i, value: "dinner" },
  { keys: /\bsnacks?\b|\btea time\b|\bevening\b/i, value: "snack" },
  { keys: /\bdesserts?\b|\bsweets?\b/i, value: "dessert" },
];

const EQUIPMENT_MENTIONS: Array<{ keys: RegExp; value: string }> = [
  { keys: /\bair[- ]?fryer\b/i, value: "air fryer" },
  { keys: /\bpressure cooker\b|\bcooker\b/i, value: "pressure cooker" },
  { keys: /\bmicrowave\b/i, value: "microwave" },
  { keys: /\bblender\b|\bmixer\b/i, value: "blender" },
  { keys: /\boven\b/i, value: "oven" },
  { keys: /\bstove\b|\bgas\b|\bstovetop\b|\bhob\b/i, value: "stove" },
  { keys: /\bno[- ]?(cook|flame)\b|\bwithout (cooking|fire|flame)\b/i, value: "no cooking" },
];

export function parseSearchQuery(rawQuery: string): StructuredQuery {
  const cleaned = stripNoise(rawQuery);
  const lower = rawQuery.toLowerCase();
  const { dish, variants } = extractDish(cleaned, rawQuery);

  const excludedIngredients = extractExclusions(rawQuery);
  const excludedSet = new Set(excludedIngredients);

  // Anything the user explicitly excluded ("without onion or garlic") must never
  // also be reported as a desired ingredient — exclusions always win.
  const ingredients = (dish ? extractIngredients(cleaned, rawQuery).filter((i) => !dish.includes(i)) : extractIngredients(cleaned, rawQuery))
    .filter((i) => !excludedSet.has(i));

  let dietaryType: string | null = null;
  for (const entry of DIET_KEYWORDS) {
    if (entry.keys.test(lower)) {
      dietaryType = entry.value;
      break;
    }
  }

  const nutritionGoals: string[] = [];
  for (const entry of GOAL_KEYWORDS) {
    if (entry.keys.test(lower) && !nutritionGoals.includes(entry.value)) nutritionGoals.push(entry.value);
  }
  // Specialized diets double as goals; keep keto/gluten-free/dairy-free/mediterranean in goals too.
  const minProteinMatch = lower.match(/(?:at least|minimum|min|over|more than|\+)\s*(\d{1,3})\s*(?:g|grams?)\s*(?:of\s*)?protein/);
  const minProteinG = minProteinMatch ? Number(minProteinMatch[1]) : null;
  if (minProteinG && !nutritionGoals.includes("high_protein")) nutritionGoals.push("high_protein");

  const calorieMatch = lower.match(/(?:under|below|less than|max(?:imum)?|within|no more than)\s*(\d{3,4})\s*(?:k?cal(?:ories)?|cals?)/);
  const maxCalories = calorieMatch ? Number(calorieMatch[1]) : null;
  if (maxCalories && !nutritionGoals.includes("low_calorie")) nutritionGoals.push("low_calorie");

  let cuisine: string | null = null;
  let region: string | null = null;
  for (const entry of CUISINE_KEYWORDS) {
    if (entry.keys.test(lower)) {
      cuisine = entry.cuisine;
      region = entry.region ?? null;
      break;
    }
  }

  let mealType: string | null = null;
  for (const entry of MEAL_KEYWORDS) {
    if (entry.keys.test(lower)) {
      mealType = entry.value;
      break;
    }
  }

  let maxCookingTime: number | null = null;
  const timeMatch = lower.match(/(?:under|below|less than|within|max(?:imum)?|no more than|in)\s*(\d{1,3})\s*(?:minutes?|mins?|m\b)/);
  if (timeMatch) maxCookingTime = Number(timeMatch[1]);
  if (!maxCookingTime && /\bquick\b|\bfast\b|\b15[- ]minute\b|\bexpress\b/.test(lower)) maxCookingTime = 20;
  if (!maxCookingTime && /\bbefore (college|work|school)\b/.test(lower)) maxCookingTime = 20;

  const equipment: string[] = [];
  const excludedEquipment: string[] = [];
  for (const entry of EQUIPMENT_MENTIONS) {
    if (!entry.keys.test(lower)) continue;
    const negative = new RegExp(`(without|no|not?|avoid|don'?t have|lack(?:ing)?)\\s+(an?\\s+|the\\s+|my\\s+)?${entry.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(lower);
    if (negative) {
      if (entry.value !== "no cooking") excludedEquipment.push(entry.value);
    } else {
      equipment.push(entry.value);
    }
  }
  if (/\bwithout (an? )?oven\b|\bno oven\b/.test(lower) && !excludedEquipment.includes("oven")) {
    excludedEquipment.push("oven");
  }

  let spiceLevel: number | null = null;
  if (/\bspicy\b|\bhot\b|\bmasala\b|\bchilly\b/.test(lower)) spiceLevel = 3;
  if (/\bmild\b|\bnot spicy\b|\bless (oil|spice|spicy)\b|\bwithout too much oil\b|\blight on oil\b/.test(lower)) {
    spiceLevel = spiceLevel === 3 ? 2 : 1;
  }

  // Intent classification
  const constraintGroups = [
    dish ? "dish" : null,
    ingredients.length ? "ingredients" : null,
    nutritionGoals.length || minProteinG || maxCalories ? "nutrition" : null,
    cuisine || region ? "cuisine" : null,
    mealType ? "meal" : null,
    maxCookingTime ? "time" : null,
    dietaryType ? "diet" : null,
    equipment.length || excludedEquipment.length ? "equipment" : null,
  ].filter(Boolean) as string[];

  let intent: SearchIntent;
  if (constraintGroups.length >= 3) intent = "combination";
  else if (dish) intent = "specific_dish";
  else if (ingredients.length) intent = "ingredient_based";
  else if (nutritionGoals.length || minProteinG || maxCalories) intent = "nutrition_based";
  else if (cuisine || region) intent = "cuisine_based";
  else if (maxCookingTime) intent = "time_based";
  else if (dietaryType) intent = "diet_restriction";
  else if (equipment.length || excludedEquipment.length) intent = "equipment_based";
  else intent = "general";

  let sortBy: StructuredQuery["sortBy"] = "smart_match";
  if (intent === "specific_dish") sortBy = "relevance";
  else if (maxCookingTime && !ingredients.length) sortBy = "fastest";
  else if (minProteinG || nutritionGoals.includes("high_protein")) sortBy = "protein";
  else if (maxCalories) sortBy = "calories";

  return StructuredQuerySchema.parse({
    intent,
    rawQuery,
    dish,
    dishVariants: variants,
    ingredients,
    excludedIngredients,
    dietaryType,
    nutritionGoals,
    minProteinG,
    maxCalories,
    cuisine,
    region,
    mealType,
    maxCookingTime,
    equipment,
    excludedEquipment,
    spiceLevel,
    sortBy,
    requiresRecipeGeneration: false,
    aiAssisted: false,
  });
}

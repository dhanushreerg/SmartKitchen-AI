import type { NormalizedIngredient } from "@/types";
import {
  CATEGORY_MAP,
  DEFAULT_UNITS,
  INGREDIENT_SYNONYMS,
} from "@/lib/ingredients/synonyms";

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  dozen: 12,
  half: 0.5,
  quarter: 0.25,
};

const UNIT_ALIASES: Record<string, string> = {
  g: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  kilogram: "kg",
  kilograms: "kg",
  ml: "ml",
  milliliter: "ml",
  milliliters: "ml",
  millilitre: "ml",
  millilitres: "ml",
  l: "l",
  liter: "l",
  liters: "l",
  litre: "l",
  litres: "l",
  cup: "cup",
  cups: "cup",
  tbsp: "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tsp: "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  slice: "slice",
  slices: "slice",
  piece: "count",
  pieces: "count",
  pc: "count",
  pcs: "count",
  count: "count",
  clove: "clove",
  cloves: "clove",
  pinch: "pinch",
  handful: "handful",
  oz: "oz",
  ounce: "oz",
  ounces: "oz",
  lb: "lb",
  pound: "lb",
  pounds: "lb",
  bunch: "bunch",
  pack: "pack",
  packet: "pack",
};

function cleanText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\w\s./-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function canonicalizeIngredientName(name: string): string {
  const cleaned = cleanText(name);
  if (!cleaned) return "";
  if (INGREDIENT_SYNONYMS[cleaned]) return INGREDIENT_SYNONYMS[cleaned];

  // Try without trailing s for simple plurals
  if (cleaned.endsWith("oes") && INGREDIENT_SYNONYMS[cleaned.slice(0, -2)]) {
    return INGREDIENT_SYNONYMS[cleaned.slice(0, -2)];
  }
  if (cleaned.endsWith("ies")) {
    const singular = `${cleaned.slice(0, -3)}y`;
    if (INGREDIENT_SYNONYMS[singular]) return INGREDIENT_SYNONYMS[singular];
  }
  if (cleaned.endsWith("s") && INGREDIENT_SYNONYMS[cleaned.slice(0, -1)]) {
    return INGREDIENT_SYNONYMS[cleaned.slice(0, -1)];
  }

  // Multi-word fuzzy: check if any synonym key is contained
  for (const [alias, canonical] of Object.entries(INGREDIENT_SYNONYMS)) {
    if (cleaned === alias || cleaned.includes(alias) || alias.includes(cleaned)) {
      if (cleaned.length >= 3 && alias.length >= 3) {
        return canonical;
      }
    }
  }

  return cleaned;
}

export function getIngredientCategory(canonicalName: string): string {
  return CATEGORY_MAP[canonicalName] ?? "other";
}

export function getDefaultUnit(canonicalName: string): string {
  return DEFAULT_UNITS[canonicalName] ?? "count";
}

function parseQuantityToken(token: string): number | null {
  if (WORD_NUMBERS[token] != null) return WORD_NUMBERS[token];
  if (/^\d+\s*\/\s*\d+$/.test(token)) {
    const [a, b] = token.split("/").map((n) => Number(n.trim()));
    if (b) return a / b;
  }
  if (/^\d+(\.\d+)?$/.test(token)) return Number(token);
  // mixed fraction like 1.5
  const mixed = token.match(/^(\d+)\.(\d+)$/);
  if (mixed) return Number(token);
  return null;
}

function normalizeUnit(unit: string | undefined | null): string {
  if (!unit) return "count";
  const cleaned = cleanText(unit);
  return UNIT_ALIASES[cleaned] ?? (cleaned || "count");
}

/**
 * Parse free-text ingredient lines such as:
 * "2 eggs", "egg x2", "two eggs", "200 g cheese", "4 slices bread"
 */
export function parseIngredientText(input: string): NormalizedIngredient {
  const original = input.trim();
  const cleaned = cleanText(original);

  if (!cleaned) {
    return {
      original,
      name: "",
      canonicalName: "",
      quantity: 1,
      unit: "count",
      category: "other",
    };
  }

  // Pattern: quantity + optional unit + name  OR  name + x + quantity
  const xPattern = cleaned.match(/^(.+?)\s*[x×]\s*(\d+(?:\.\d+)?)$/i);
  if (xPattern) {
    const namePart = xPattern[1].trim();
    const quantity = Number(xPattern[2]);
    const canonicalName = canonicalizeIngredientName(namePart);
    return {
      original,
      name: canonicalName || namePart,
      canonicalName,
      quantity,
      unit: getDefaultUnit(canonicalName),
      category: getIngredientCategory(canonicalName),
    };
  }

  const tokens = cleaned.split(" ");
  let quantity = 1;
  let unit = "";
  let nameTokens = tokens;

  const firstQty = parseQuantityToken(tokens[0] ?? "");
  if (firstQty != null) {
    quantity = firstQty;
    nameTokens = tokens.slice(1);

    // second token might be unit
    if (nameTokens.length > 0) {
      const maybeUnit = normalizeUnit(nameTokens[0]);
      if (
        UNIT_ALIASES[cleanText(nameTokens[0])] ||
        ["g", "kg", "ml", "l", "cup", "tbsp", "tsp", "slice", "clove", "oz", "lb", "pinch", "handful", "bunch", "pack"].includes(
          maybeUnit,
        )
      ) {
        unit = maybeUnit;
        nameTokens = nameTokens.slice(1);
      }
    }
  } else if (tokens.length >= 2) {
    // "eggs 2" style
    const lastQty = parseQuantityToken(tokens[tokens.length - 1] ?? "");
    if (lastQty != null) {
      quantity = lastQty;
      nameTokens = tokens.slice(0, -1);
    }
  }

  const namePart = nameTokens.join(" ").trim() || cleaned;
  const canonicalName = canonicalizeIngredientName(namePart);
  const finalUnit = unit || getDefaultUnit(canonicalName);

  return {
    original,
    name: canonicalName || namePart,
    canonicalName,
    quantity,
    unit: finalUnit,
    category: getIngredientCategory(canonicalName),
  };
}

export function normalizeIngredientInput(input: {
  name: string;
  quantity?: number;
  unit?: string;
  category?: string;
}): NormalizedIngredient {
  const parsed = parseIngredientText(input.name);
  const canonicalName =
    canonicalizeIngredientName(input.name) || parsed.canonicalName;

  return {
    original: input.name,
    name: canonicalName || parsed.name,
    canonicalName,
    quantity: input.quantity ?? parsed.quantity,
    unit: normalizeUnit(input.unit) || parsed.unit || getDefaultUnit(canonicalName),
    category: input.category || getIngredientCategory(canonicalName),
  };
}

/** Convert quantities between compatible units where possible */
export function convertQuantity(
  quantity: number,
  fromUnit: string,
  toUnit: string,
): number | null {
  const from = normalizeUnit(fromUnit);
  const to = normalizeUnit(toUnit);
  if (from === to) return quantity;

  const toMl: Record<string, number> = {
    ml: 1,
    l: 1000,
    cup: 240,
    tbsp: 15,
    tsp: 5,
  };
  const toG: Record<string, number> = {
    g: 1,
    kg: 1000,
    oz: 28.35,
    lb: 453.6,
  };

  if (toMl[from] != null && toMl[to] != null) {
    return (quantity * toMl[from]) / toMl[to];
  }
  if (toG[from] != null && toG[to] != null) {
    return (quantity * toG[from]) / toG[to];
  }

  // count-like units treated as equivalent if both count-family
  const countFamily = new Set(["count", "slice", "clove", "piece", "pinch", "handful", "bunch", "pack"]);
  if (countFamily.has(from) && countFamily.has(to)) {
    return quantity;
  }

  return null;
}

export function areUnitsCompatible(a: string, b: string): boolean {
  if (normalizeUnit(a) === normalizeUnit(b)) return true;
  return convertQuantity(1, a, b) != null;
}

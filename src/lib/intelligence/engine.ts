import { evaluateDietConstraints, normalizeProfile } from "@/lib/diet/rules";
import { estimateRecipeNutrition } from "@/lib/diet/nutrition";
import { areUnitsCompatible, convertQuantity } from "@/lib/ingredients/normalize";
import { clamp, daysUntil } from "@/lib/utils";
import type { DietProfile, RecipeWithDetails, SpoilageRiskLevel, StorageType } from "@/types";

export interface InventoryItemRecord {
  id: number;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
  category: string;
  expiryDate?: string | null;
  purchaseDate?: string | null;
  storageType?: string | null;
  purchasePrice?: number | null;
  supplier?: string | null;
  dailyConsumptionRate?: number | null;
}

export interface TransactionRecord {
  canonicalName: string;
  transactionType: string; // 'purchase' | 'consume' | 'waste' | 'adjust'
  quantity: number;
  unit: string;
  unitPrice?: number | null;
  totalCost?: number | null;
  occurredAt: Date | string;
}

export interface FeedbackRecord {
  actionType: string;
  feedback: string; // 'followed' | 'chose_other' | 'purchased_anyway' | 'no_longer_have'
  affectedIngredients: string[];
  createdAt: Date | string;
}

export interface DecisionWeights {
  spoilageRiskReduction: number;
  inventoryUtilization: number;
  nutritionSuitability: number;
  purchaseAvoidance: number;
  mealPlanCompatibility: number;
  cookingEffort: number;
  budgetImpact: number;
}

export const DEFAULT_DECISION_WEIGHTS: DecisionWeights = {
  spoilageRiskReduction: 0.3,
  inventoryUtilization: 0.2,
  nutritionSuitability: 0.14,
  purchaseAvoidance: 0.14,
  mealPlanCompatibility: 0.08,
  cookingEffort: 0.07,
  budgetImpact: 0.07,
};

/** Typical shelf-life (days) by ingredient + storage when expiry date is missing (always labeled as estimate). */
const DEFAULT_SHELF_LIFE_DAYS: Record<string, { refrigerated: number; counter: number; pantry: number; freezer: number }> = {
  spinach: { refrigerated: 3, counter: 1, pantry: 1, freezer: 60 },
  milk: { refrigerated: 3, counter: 1, pantry: 1, freezer: 30 },
  yogurt: { refrigerated: 5, counter: 1, pantry: 1, freezer: 30 },
  paneer: { refrigerated: 4, counter: 1, pantry: 1, freezer: 45 },
  tomato: { refrigerated: 6, counter: 3, pantry: 3, freezer: 60 },
  onion: { refrigerated: 14, counter: 14, pantry: 21, freezer: 60 },
  egg: { refrigerated: 14, counter: 7, pantry: 7, freezer: 30 },
  bread: { refrigerated: 6, counter: 4, pantry: 4, freezer: 60 },
  cheese: { refrigerated: 12, counter: 2, pantry: 2, freezer: 60 },
  chicken: { refrigerated: 2, counter: 1, pantry: 1, freezer: 90 },
  fish: { refrigerated: 2, counter: 1, pantry: 1, freezer: 60 },
  mushroom: { refrigerated: 4, counter: 2, pantry: 2, freezer: 45 },
  cilantro: { refrigerated: 4, counter: 1, pantry: 1, freezer: 30 },
  avocado: { refrigerated: 4, counter: 3, pantry: 3, freezer: 30 },
  potato: { refrigerated: 21, counter: 18, pantry: 28, freezer: 60 },
  carrot: { refrigerated: 14, counter: 5, pantry: 5, freezer: 90 },
  cucumber: { refrigerated: 6, counter: 3, pantry: 3, freezer: 30 },
  "bell pepper": { refrigerated: 7, counter: 3, pantry: 3, freezer: 60 },
  tofu: { refrigerated: 5, counter: 1, pantry: 1, freezer: 60 },
  rice: { refrigerated: 180, counter: 180, pantry: 180, freezer: 365 },
  lentil: { refrigerated: 180, counter: 180, pantry: 180, freezer: 365 },
};

/**
 * Fallback reference price per base unit (INR) used ONLY when a user hasn't entered purchase prices.
 * Every financial figure derived from these explicitly flags `priceSource: "estimated_assumption"`.
 */
const REFERENCE_UNIT_PRICE_INR: Record<string, { price: number; perQty: number; unit: string }> = {
  milk: { price: 32, perQty: 500, unit: "ml" },
  spinach: { price: 35, perQty: 250, unit: "g" },
  tomato: { price: 8, perQty: 1, unit: "count" },
  onion: { price: 7, perQty: 1, unit: "count" },
  egg: { price: 7.5, perQty: 1, unit: "count" },
  bread: { price: 4.5, perQty: 1, unit: "slice" },
  cheese: { price: 55, perQty: 100, unit: "g" },
  paneer: { price: 85, perQty: 200, unit: "g" },
  chicken: { price: 75, perQty: 250, unit: "g" },
  potato: { price: 6, perQty: 1, unit: "count" },
  carrot: { price: 9, perQty: 1, unit: "count" },
  mushroom: { price: 60, perQty: 200, unit: "g" },
  yogurt: { price: 40, perQty: 400, unit: "g" },
};

/** Baseline daily household consumption per person when no history exists (strictly labeled as initial estimate). */
const BASELINE_DAILY_USAGE_PER_PERSON: Record<string, { qty: number; unit: string }> = {
  milk: { qty: 125, unit: "ml" },
  tomato: { qty: 0.4, unit: "count" },
  onion: { qty: 0.35, unit: "count" },
  spinach: { qty: 35, unit: "g" },
  egg: { qty: 0.75, unit: "count" },
  bread: { qty: 1, unit: "slice" },
  cheese: { qty: 15, unit: "g" },
  potato: { qty: 0.4, unit: "count" },
  rice: { qty: 0.35, unit: "cup" },
  lentil: { qty: 0.25, unit: "cup" },
};

/** Safe unit-family identifier so 500 ml milk and 500 g spinach are NEVER equated. */
export function getUnitFamily(unit: string): "mass" | "volume" | "count" {
  const u = unit.toLowerCase().trim();
  if (["g", "gram", "grams", "kg", "kilogram", "oz", "lb"].includes(u)) return "mass";
  if (["ml", "l", "liter", "liters", "cup", "cups", "tbsp", "tsp"].includes(u)) return "volume";
  return "count";
}

export interface ItemIntelligence {
  id: number;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
  unitFamily: "mass" | "volume" | "count";
  category: string;
  storageType: StorageType;
  expiryDate: string | null;
  daysRemaining: number | null;
  expiryIsEstimated: boolean;
  riskLevel: SpoilageRiskLevel;
  riskScore: number; // 0..100
  dailyConsumptionRate: number;
  consumptionSource: "user_provided" | "recorded_history" | "initial_estimate";
  estimatedDaysOfSupply: number | null;
  predictedUnusedInWindow: number;
  overstocked: boolean;
  estimatedValueAtRiskInr: number | null;
  priceSource: "user_price" | "estimated_assumption" | "unavailable";
  unitPriceInr: number | null;
  safetyNote: string | null;
}

export interface CounterfactualScenario {
  id: string;
  actionType: "cook_recipe" | "avoid_purchase" | "buy_item" | "prioritize_use";
  title: string;
  subtitle: string;
  recipeId?: number | null;
  score: number;
  scoreBreakdown: {
    spoilageRiskReduction: number;
    inventoryUtilization: number;
    nutritionSuitability: number;
    purchaseAvoidance: number;
    mealPlanCompatibility: number;
    cookingEffort: number;
    budgetImpact: number;
  };
  ingredientsConsumed: Array<{ name: string; canonicalName: string; quantity: number; unit: string }>;
  newPurchasesRequired: Array<{ name: string; quantity: number; unit: string }>;
  wasteRiskBefore: number;
  wasteRiskAfter: number;
  wasteRiskDelta: number;
  moneyAtRiskBeforeInr: number;
  moneyAtRiskAfterInr: number;
  potentialSavingsInr: number;
  priceBasis: "actual_prices" | "mixed_actual_and_estimated" | "estimated_assumptions" | "unavailable";
  nutritionContribution: { calories: number; protein: number; carbs: number; fat: number } | null;
  servings: number;
  whyReasons: string[];
  sevenDayImpact: string;
}

export interface ForecastDay {
  dayOffset: number;
  date: string;
  label: string;
  remainingItemsCount: number;
  predictedConsumedQtyNormalized: number;
  atRiskItemsCount: number;
  estimatedWasteRiskInr: number;
  expiringItems: string[];
  suggestedMeal: string | null;
}

export interface KitchenIntelligenceReport {
  generatedAt: string;
  windowDays: number;
  householdSize: number;
  inventoryHealthScore: number; // 0..100
  totalItems: number;
  itemsAtRiskCount: number;
  expiredItemsCount: number;
  overstockedItems: ItemIntelligence[];
  attentionItems: ItemIntelligence[];
  allItems: ItemIntelligence[];
  metrics: {
    predictedWasteValueInr: number;
    potentiallyAvoidableWasteInr: number;
    actualMeasuredWasteInr: number;
    priceSourceLabel: string;
    hasActualPrices: boolean;
    hasConsumptionHistory: boolean;
  };
  recommendedActions: Array<{
    id: string;
    priority: "urgent" | "high" | "smart";
    actionType: CounterfactualScenario["actionType"];
    title: string;
    summary: string;
    why: string[];
    affectedIngredients: string[];
    recipeId?: number | null;
  }>;
  scenarios: CounterfactualScenario[];
  forecast: ForecastDay[];
  foodSafetyNotice: string;
}

function estimateShelfLifeRemaining(item: InventoryItemRecord): {
  days: number | null;
  estimated: boolean;
} {
  if (item.expiryDate) {
    return { days: daysUntil(item.expiryDate), estimated: false };
  }
  const storage = (item.storageType as StorageType) || "refrigerated";
  const shelf = DEFAULT_SHELF_LIFE_DAYS[item.canonicalName];
  if (!shelf) return { days: 7, estimated: true };
  const totalShelf = shelf[storage] ?? shelf.refrigerated;
  if (item.purchaseDate) {
    const purchased = new Date(item.purchaseDate);
    if (!Number.isNaN(purchased.getTime())) {
      const elapsed = Math.max(0, Math.floor((Date.now() - purchased.getTime()) / (1000 * 60 * 60 * 24)));
      return { days: totalShelf - elapsed, estimated: true };
    }
  }
  return { days: totalShelf, estimated: true };
}

function estimateUnitPrice(
  item: InventoryItemRecord,
  txs: TransactionRecord[],
): { unitPrice: number | null; source: ItemIntelligence["priceSource"] } {
  if (item.purchasePrice != null && item.purchasePrice > 0 && item.quantity > 0) {
    return { unitPrice: item.purchasePrice / item.quantity, source: "user_price" };
  }
  // Look at latest purchase transaction with price
  const recentPurchase = txs.find(
    (t) =>
      t.canonicalName === item.canonicalName &&
      t.transactionType === "purchase" &&
      (t.unitPrice != null || (t.totalCost != null && t.quantity > 0)),
  );
  if (recentPurchase) {
    const up =
      recentPurchase.unitPrice ??
      (recentPurchase.totalCost != null && recentPurchase.quantity > 0
        ? recentPurchase.totalCost / recentPurchase.quantity
        : null);
    if (up != null && areUnitsCompatible(recentPurchase.unit, item.unit)) {
      const converted = convertQuantity(1, item.unit, recentPurchase.unit);
      if (converted != null) return { unitPrice: up * converted, source: "user_price" };
    }
  }

  const ref = REFERENCE_UNIT_PRICE_INR[item.canonicalName];
  if (ref && areUnitsCompatible(item.unit, ref.unit)) {
    const inRefUnit = convertQuantity(1, item.unit, ref.unit);
    if (inRefUnit != null) {
      return { unitPrice: (ref.price / ref.perQty) * inRefUnit, source: "estimated_assumption" };
    }
  }
  return { unitPrice: null, source: "unavailable" };
}

function estimateDailyConsumption(
  item: InventoryItemRecord,
  txs: TransactionRecord[],
  householdSize: number,
  plannedWeeklyUsage: number,
): { rate: number; source: ItemIntelligence["consumptionSource"] } {
  if (item.dailyConsumptionRate != null && item.dailyConsumptionRate > 0) {
    return { rate: item.dailyConsumptionRate, source: "user_provided" };
  }

  const consumeTxs = txs.filter(
    (t) =>
      t.canonicalName === item.canonicalName &&
      t.transactionType === "consume" &&
      areUnitsCompatible(t.unit, item.unit),
  );

  if (consumeTxs.length > 0) {
    let totalConsumed = 0;
    let earliest = Date.now();
    for (const tx of consumeTxs) {
      const converted = convertQuantity(tx.quantity, tx.unit, item.unit) ?? tx.quantity;
      totalConsumed += converted;
      const ts = new Date(tx.occurredAt).getTime();
      if (!Number.isNaN(ts) && ts < earliest) earliest = ts;
    }
    const spanDays = Math.max(1, Math.min(30, Math.ceil((Date.now() - earliest) / (1000 * 60 * 60 * 24)) || 1));
    const historyRate = totalConsumed / spanDays;
    const blended = plannedWeeklyUsage > 0 ? Math.max(historyRate, plannedWeeklyUsage / 7) : historyRate;
    return { rate: Math.round(blended * 100) / 100, source: "recorded_history" };
  }

  if (plannedWeeklyUsage > 0) {
    return { rate: Math.round((plannedWeeklyUsage / 7) * 100) / 100, source: "initial_estimate" };
  }

  const baseline = BASELINE_DAILY_USAGE_PER_PERSON[item.canonicalName];
  if (baseline && areUnitsCompatible(baseline.unit, item.unit)) {
    const converted = convertQuantity(baseline.qty * householdSize, baseline.unit, item.unit);
    if (converted != null) {
      return { rate: Math.round(converted * 100) / 100, source: "initial_estimate" };
    }
  }

  return { rate: Math.round((item.quantity / 10) * 100) / 100, source: "initial_estimate" };
}

function classifySpoilageRisk(
  daysRemaining: number | null,
  predictedUnused: number,
  quantity: number,
): { level: SpoilageRiskLevel; score: number; safetyNote: string | null } {
  if (daysRemaining != null && daysRemaining < 0) {
    return {
      level: "expired",
      score: 100,
      safetyNote:
        "Past expiry date — do NOT consume just to avoid waste. Inspect carefully and discard safely.",
    };
  }
  const unusedRatio = quantity > 0 ? clamp(predictedUnused / quantity) : 0;
  if (daysRemaining != null && daysRemaining <= 1) {
    return { level: "critical", score: Math.round(85 + unusedRatio * 15), safetyNote: null };
  }
  if (daysRemaining != null && daysRemaining <= 2) {
    return { level: "high", score: Math.round(68 + unusedRatio * 20), safetyNote: null };
  }
  if (daysRemaining != null && daysRemaining <= 4) {
    return { level: "moderate", score: Math.round(42 + unusedRatio * 25), safetyNote: null };
  }
  if (unusedRatio >= 0.5 && daysRemaining != null && daysRemaining <= 7) {
    return { level: "moderate", score: Math.round(38 + unusedRatio * 20), safetyNote: null };
  }
  return { level: "low", score: Math.round(10 + unusedRatio * 20), safetyNote: null };
}

export function buildKitchenIntelligenceReport(input: {
  inventory: InventoryItemRecord[];
  transactions: TransactionRecord[];
  feedbackHistory?: FeedbackRecord[];
  recipes: RecipeWithDetails[];
  dietProfile: DietProfile;
  allergies: string[];
  intolerances?: string[];
  dislikedIngredients: string[];
  healthConditions: string[];
  householdSize: number;
  plannedIngredients?: Array<{ canonicalName: string; quantity: number; unit: string }>;
  windowDays?: number;
  weights?: Partial<DecisionWeights>;
}): KitchenIntelligenceReport {
  const windowDays = input.windowDays ?? 7;
  const householdSize = Math.max(1, input.householdSize || 2);
  const weights: DecisionWeights = { ...DEFAULT_DECISION_WEIGHTS, ...input.weights };

  const plannedByCanonical = new Map<string, { qty: number; unit: string }>();
  for (const p of input.plannedIngredients ?? []) {
    const prev = plannedByCanonical.get(p.canonicalName);
    if (!prev) plannedByCanonical.set(p.canonicalName, { qty: p.quantity, unit: p.unit });
    else if (areUnitsCompatible(p.unit, prev.unit)) {
      prev.qty += convertQuantity(p.quantity, p.unit, prev.unit) ?? 0;
    }
  }

  // Analyze each inventory item
  const allItems: ItemIntelligence[] = input.inventory.map((item) => {
    const { days, estimated } = estimateShelfLifeRemaining(item);
    const planned = plannedByCanonical.get(item.canonicalName);
    const plannedInItemUnit =
      planned && areUnitsCompatible(planned.unit, item.unit)
        ? convertQuantity(planned.qty, planned.unit, item.unit) ?? 0
        : 0;

    const { rate, source: consumptionSource } = estimateDailyConsumption(
      item,
      input.transactions,
      householdSize,
      plannedInItemUnit,
    );

    const effectiveHorizon = days != null && days >= 0 ? Math.min(windowDays, Math.max(days, 0.5)) : windowDays;
    const predictedConsumed = rate * effectiveHorizon;
    const predictedUnused =
      days != null && days < 0
        ? item.quantity
        : days != null && days <= windowDays
          ? Math.max(0, Math.round((item.quantity - predictedConsumed) * 100) / 100)
          : 0;

    const { level, score, safetyNote } = classifySpoilageRisk(days, predictedUnused, item.quantity);
    const { unitPrice, source: priceSource } = estimateUnitPrice(item, input.transactions);

    const daysOfSupply = rate > 0 ? Math.round((item.quantity / rate) * 10) / 10 : null;
    const recentPurchases = input.transactions.filter(
      (t) =>
        t.canonicalName === item.canonicalName &&
        t.transactionType === "purchase" &&
        Date.now() - new Date(t.occurredAt).getTime() <= 14 * 86400_000,
    ).length;

    const overstocked =
      level !== "expired" &&
      ((daysOfSupply != null && days != null && daysOfSupply > Math.max(days, 1) * 1.15 && item.quantity >= 2) ||
        (daysOfSupply != null && daysOfSupply > windowDays * 1.4 && days != null && days <= 10) ||
        (recentPurchases >= 2 && predictedUnused > item.quantity * 0.35));

    const qtyAtRisk = level === "expired" ? item.quantity : predictedUnused;
    const estimatedValueAtRiskInr =
      unitPrice != null && qtyAtRisk > 0 ? Math.round(qtyAtRisk * unitPrice) : 0;

    return {
      id: item.id,
      name: item.name,
      canonicalName: item.canonicalName,
      quantity: item.quantity,
      unit: item.unit,
      unitFamily: getUnitFamily(item.unit),
      category: item.category,
      storageType: ((item.storageType as StorageType) || "refrigerated"),
      expiryDate: item.expiryDate ?? null,
      daysRemaining: days,
      expiryIsEstimated: estimated,
      riskLevel: level,
      riskScore: score,
      dailyConsumptionRate: rate,
      consumptionSource,
      estimatedDaysOfSupply: daysOfSupply,
      predictedUnusedInWindow: predictedUnused,
      overstocked,
      estimatedValueAtRiskInr: priceSource === "unavailable" ? null : estimatedValueAtRiskInr,
      priceSource,
      unitPriceInr: unitPrice != null ? Math.round(unitPrice * 100) / 100 : null,
      safetyNote,
    };
  });

  const safeItems = allItems.filter((i) => i.riskLevel !== "expired");
  const expiredItems = allItems.filter((i) => i.riskLevel === "expired");
  const attentionItems = safeItems
    .filter((i) => i.riskLevel === "critical" || i.riskLevel === "high" || i.riskLevel === "moderate")
    .sort((a, b) => b.riskScore - a.riskScore);
  const overstockedItems = safeItems.filter((i) => i.overstocked);

  const predictedWasteValueInr = Math.round(
    safeItems.reduce((sum, i) => sum + (i.estimatedValueAtRiskInr ?? 0), 0),
  );
  const actualMeasuredWasteInr = Math.round(
    input.transactions
      .filter((t) => t.transactionType === "waste")
      .reduce((sum, t) => sum + (t.totalCost ?? (t.unitPrice ? t.unitPrice * t.quantity : 0)), 0),
  );

  const hasActualPrices = allItems.some((i) => i.priceSource === "user_price");
  const hasEstimatedPrices = allItems.some((i) => i.priceSource === "estimated_assumption");
  const priceSourceLabel = hasActualPrices && !hasEstimatedPrices
    ? "Calculated from your entered purchase prices."
    : hasActualPrices && hasEstimatedPrices
      ? "Uses your entered prices where provided, with illustrative Indian market estimates for unpriced items."
      : "Illustrative estimate based on reference unit prices (enter actual prices in Inventory for personalized cost tracking).";

  const hasConsumptionHistory = input.transactions.some((t) => t.transactionType === "consume");

  // Learn from past user feedback (soft nudge on ignored vs followed actions)
  const ignoredIngredients = new Set(
    (input.feedbackHistory ?? [])
      .filter((f) => f.feedback === "chose_other")
      .flatMap((f) => f.affectedIngredients),
  );

  // Filter recipes by hard diet/allergy/medical constraints & NO expired items
  const profile = normalizeProfile(input.dietProfile);
  const spec = new Set(profile.specialized ?? []);
  if (input.healthConditions.includes("celiac")) spec.add("gluten_free");
  if (input.healthConditions.includes("lactose_intolerance")) spec.add("dairy_free");
  const effectiveProfile: DietProfile = { ...profile, specialized: [...spec] };
  const allAllergies = [...input.allergies, ...(input.intolerances ?? [])];

  const safeMap = new Map(safeItems.map((i) => [i.canonicalName, i]));
  const totalRiskBefore = safeItems.reduce((s, i) => s + i.riskScore, 0);
  const avgRiskBefore = safeItems.length > 0 ? Math.round(totalRiskBefore / safeItems.length) : 0;

  const scenarios: CounterfactualScenario[] = [];

  // 1. Evaluate cooking candidate recipes (up to top 5 diverse safe dishes using available pantry)
  const candidateRecipes: Array<{ recipe: RecipeWithDetails; matchRatio: number; urgencyHit: number }> = [];
  for (const recipe of input.recipes) {
    const nutrition = estimateRecipeNutrition({
      calories: recipe.nutrition?.calories,
      protein: recipe.nutrition?.protein,
      carbs: recipe.nutrition?.carbs,
      fat: recipe.nutrition?.fat,
      ingredients: recipe.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
      dietaryTags: recipe.dietaryTags,
    });
    const dietCheck = evaluateDietConstraints(
      {
        dietaryTags: recipe.dietaryTags,
        allergens: recipe.allergens,
        ingredients: recipe.ingredients.map((i) => ({
          canonicalName: i.canonicalName,
          optional: i.optional,
        })),
        nutrition,
        totalTime: recipe.totalTime,
      },
      effectiveProfile,
      { allergies: allAllergies, dislikedIngredients: input.dislikedIngredients },
    );
    if (!dietCheck.passed) continue;

    const req = recipe.ingredients.filter((i) => !i.optional);
    const availableReq = req.filter((i) => safeMap.has(i.canonicalName));
    if (availableReq.length === 0) continue;
    const matchRatio = availableReq.length / Math.max(req.length, 1);
    const urgencyHit = availableReq.reduce((s, i) => s + (safeMap.get(i.canonicalName)?.riskScore ?? 0), 0);
    candidateRecipes.push({ recipe, matchRatio, urgencyHit });
  }

  candidateRecipes.sort((a, b) => b.urgencyHit * 0.6 + b.matchRatio * 40 - (a.urgencyHit * 0.6 + a.matchRatio * 40));

  for (const cand of candidateRecipes.slice(0, 4)) {
    const recipe = cand.recipe;
    const scale = householdSize / Math.max(recipe.servings || 1, 1);
    const consumed: CounterfactualScenario["ingredientsConsumed"] = [];
    const missing: CounterfactualScenario["newPurchasesRequired"] = [];
    let riskReductionPts = 0;
    let savedInr = 0;

    for (const ing of recipe.ingredients) {
      const inv = safeMap.get(ing.canonicalName);
      const needed = Math.round(ing.quantity * scale * 10) / 10;
      if (inv) {
        const converted = areUnitsCompatible(ing.unit, inv.unit)
          ? convertQuantity(needed, ing.unit, inv.unit) ?? needed
          : Math.min(needed, inv.quantity);
        const usedQty = Math.min(inv.quantity, Math.round(converted * 100) / 100);
        consumed.push({ name: inv.name, canonicalName: inv.canonicalName, quantity: usedQty, unit: inv.unit });
        if (inv.predictedUnusedInWindow > 0) {
          const avoidedQty = Math.min(usedQty, inv.predictedUnusedInWindow);
          const fractionSaved = avoidedQty / Math.max(inv.quantity, 1);
          riskReductionPts += inv.riskScore * fractionSaved;
          if (inv.unitPriceInr != null) savedInr += avoidedQty * inv.unitPriceInr;
        }
      } else if (!ing.optional) {
        missing.push({ name: ing.name, quantity: needed, unit: ing.unit });
      }
    }

    const spoilageScore = clamp(riskReductionPts / 90);
    const invUtilScore = clamp(consumed.length / Math.max(safeItems.length, 1));
    const purchaseAvoidScore = missing.length === 0 ? 1 : clamp(1 - missing.length * 0.35);
    const effortScore = clamp(1 - recipe.totalTime / 75);
    const nutr = estimateRecipeNutrition({
      calories: recipe.nutrition?.calories,
      protein: recipe.nutrition?.protein,
      carbs: recipe.nutrition?.carbs,
      fat: recipe.nutrition?.fat,
      ingredients: recipe.ingredients.map((i) => ({ canonicalName: i.canonicalName })),
      dietaryTags: recipe.dietaryTags,
    });
    const nutritionScore = nutr.protein >= 14 && nutr.fiber >= 4 ? 0.9 : 0.72;
    const mealPlanScore = consumed.some((c) => plannedByCanonical.has(c.canonicalName)) ? 0.9 : 0.65;
    const budgetScore = purchaseAvoidScore;

    // Slight adjustment if user repeatedly ignored similar ingredients
    const ignoredPenalty = consumed.every((c) => ignoredIngredients.has(c.canonicalName)) ? 4 : 0;

    const weighted = {
      spoilageRiskReduction: Math.round(spoilageScore * weights.spoilageRiskReduction * 1000) / 10,
      inventoryUtilization: Math.round(invUtilScore * weights.inventoryUtilization * 1000) / 10,
      nutritionSuitability: Math.round(nutritionScore * weights.nutritionSuitability * 1000) / 10,
      purchaseAvoidance: Math.round(purchaseAvoidScore * weights.purchaseAvoidance * 1000) / 10,
      mealPlanCompatibility: Math.round(mealPlanScore * weights.mealPlanCompatibility * 1000) / 10,
      cookingEffort: Math.round(effortScore * weights.cookingEffort * 1000) / 10,
      budgetImpact: Math.round(budgetScore * weights.budgetImpact * 1000) / 10,
    };
    const score = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          (weighted.spoilageRiskReduction +
            weighted.inventoryUtilization +
            weighted.nutritionSuitability +
            weighted.purchaseAvoidance +
            weighted.mealPlanCompatibility +
            weighted.cookingEffort +
            weighted.budgetImpact -
            ignoredPenalty) *
            10,
        ) / 10,
      ),
    );

    const wasteRiskAfter = Math.max(0, Math.round(avgRiskBefore - spoilageScore * 38));
    const potentialSavingsInr = Math.round(savedInr);
    const moneyAfter = Math.max(0, predictedWasteValueInr - potentialSavingsInr);

    const urgentConsumed = consumed.filter((c) => {
      const it = safeMap.get(c.canonicalName);
      return it && (it.riskLevel === "critical" || it.riskLevel === "high");
    });

    const whyReasons: string[] = [];
    if (urgentConsumed.length > 0) {
      whyReasons.push(
        `Prioritizes perishable ${urgentConsumed.map((u) => u.name).join(" & ")} before expiry.`,
      );
    }
    whyReasons.push(
      `Uses ${consumed.length} ingredient${consumed.length === 1 ? "" : "s"} already in your kitchen (${consumed
        .map((c) => `${c.name} ${c.quantity} ${c.unit}`)
        .slice(0, 3)
        .join(", ")}).`,
    );
    if (missing.length === 0) {
      whyReasons.push("Requires zero additional shopping today.");
    } else {
      whyReasons.push(`Needs ${missing.length} small item${missing.length === 1 ? "" : "s"} (${missing.map((m) => m.name).join(", ")}).`);
    }
    whyReasons.push(`Fits your active dietary rules and takes ~${recipe.totalTime} min.`);

    scenarios.push({
      id: `cook-${recipe.id}`,
      actionType: "cook_recipe",
      title: `Cook ${recipe.name} today`,
      subtitle: `${recipe.totalTime} min · ${householdSize} servings · ${missing.length === 0 ? "No shopping needed" : `${missing.length} extra item(s)`}`,
      recipeId: recipe.id,
      score,
      scoreBreakdown: weighted,
      ingredientsConsumed: consumed,
      newPurchasesRequired: missing,
      wasteRiskBefore: avgRiskBefore,
      wasteRiskAfter,
      wasteRiskDelta: wasteRiskAfter - avgRiskBefore,
      moneyAtRiskBeforeInr: predictedWasteValueInr,
      moneyAtRiskAfterInr: moneyAfter,
      potentialSavingsInr,
      priceBasis: hasActualPrices
        ? hasEstimatedPrices
          ? "mixed_actual_and_estimated"
          : "actual_prices"
        : hasEstimatedPrices
          ? "estimated_assumptions"
          : "unavailable",
      nutritionContribution: {
        calories: nutr.calories,
        protein: nutr.protein,
        carbs: nutr.carbs,
        fat: nutr.fat,
      },
      servings: householdSize,
      whyReasons,
      sevenDayImpact:
        potentialSavingsInr > 0
          ? `Lowers 7-day waste risk by ${Math.abs(wasteRiskAfter - avgRiskBefore)} points and protects an estimated ₹${potentialSavingsInr} of ingredients.`
          : `Uses existing inventory cleanly while keeping ${recipe.name} aligned with your weekly goals.`,
    });
  }

  // 2. Counterfactual purchase scenarios for overstocked or well-stocked perishable items
  const overstockTarget = overstockedItems[0] ?? safeItems.find((i) => i.canonicalName === "tomato");
  if (overstockTarget) {
    const addedCost = overstockTarget.unitPriceInr
      ? Math.round(overstockTarget.unitPriceInr * Math.max(2, Math.round(overstockTarget.quantity * 0.5)))
      : 30;
    scenarios.push({
      id: `avoid-buy-${overstockTarget.canonicalName}`,
      actionType: "avoid_purchase",
      title: `Avoid buying more ${overstockTarget.name}`,
      subtitle: `You already have ${overstockTarget.quantity} ${overstockTarget.unit} (~${overstockTarget.estimatedDaysOfSupply ?? "?"} days supply)`,
      score: 82,
      scoreBreakdown: {
        spoilageRiskReduction: 22,
        inventoryUtilization: 14,
        nutritionSuitability: 10,
        purchaseAvoidance: 14,
        mealPlanCompatibility: 8,
        cookingEffort: 7,
        budgetImpact: 7,
      },
      ingredientsConsumed: [],
      newPurchasesRequired: [],
      wasteRiskBefore: avgRiskBefore,
      wasteRiskAfter: Math.max(0, avgRiskBefore - 8),
      wasteRiskDelta: -8,
      moneyAtRiskBeforeInr: predictedWasteValueInr,
      moneyAtRiskAfterInr: predictedWasteValueInr,
      potentialSavingsInr: addedCost,
      priceBasis: overstockTarget.priceSource === "user_price" ? "actual_prices" : "estimated_assumptions",
      nutritionContribution: null,
      servings: householdSize,
      whyReasons: [
        `${overstockTarget.quantity} ${overstockTarget.unit} of ${overstockTarget.name} are already stocked.`,
        `Estimated consumption rate (${overstockTarget.dailyConsumptionRate} ${overstockTarget.unit}/day) indicates current stock covers near-term meals.`,
        "Skipping a repeat purchase prevents unnecessary overstocking and spoilage risk.",
      ],
      sevenDayImpact: `Avoids adding ~₹${addedCost} in overstocked ${overstockTarget.name} at risk of going unused.`,
    });

    // Counterfactual negative comparison scenario ("What if I buy more anyway?")
    scenarios.push({
      id: `buy-more-${overstockTarget.canonicalName}`,
      actionType: "buy_item",
      title: `Purchase more ${overstockTarget.name} today`,
      subtitle: "Counterfactual comparison — impact of buying while already stocked",
      score: 26,
      scoreBreakdown: {
        spoilageRiskReduction: 2,
        inventoryUtilization: 4,
        nutritionSuitability: 8,
        purchaseAvoidance: 0,
        mealPlanCompatibility: 4,
        cookingEffort: 6,
        budgetImpact: 2,
      },
      ingredientsConsumed: [],
      newPurchasesRequired: [
        {
          name: overstockTarget.name,
          quantity: Math.max(2, Math.round(overstockTarget.quantity * 0.5)),
          unit: overstockTarget.unit,
        },
      ],
      wasteRiskBefore: avgRiskBefore,
      wasteRiskAfter: Math.min(100, avgRiskBefore + 18),
      wasteRiskDelta: +18,
      moneyAtRiskBeforeInr: predictedWasteValueInr,
      moneyAtRiskAfterInr: predictedWasteValueInr + addedCost,
      potentialSavingsInr: -addedCost,
      priceBasis: overstockTarget.priceSource === "user_price" ? "actual_prices" : "estimated_assumptions",
      nutritionContribution: null,
      servings: householdSize,
      whyReasons: [
        `Existing stock: ${overstockTarget.quantity} ${overstockTarget.unit} of ${overstockTarget.name}.`,
        "Purchasing additional stock increases overstocking and spoilage likelihood over the next 7 days.",
        `Adds ~₹${addedCost} to money at risk (based on ${overstockTarget.priceSource === "user_price" ? "entered prices" : "reference estimates"}).`,
      ],
      sevenDayImpact: `Increases spoilage risk by +18 points and puts an additional ~₹${addedCost} at risk.`,
    });
  }

  // 3. Prioritize opened/short-shelf-life staple like milk
  const milkOrDairy = safeItems.find(
    (i) => (i.canonicalName === "milk" || i.canonicalName === "yogurt") && (i.daysRemaining ?? 99) <= 4,
  );
  if (milkOrDairy) {
    const val = milkOrDairy.estimatedValueAtRiskInr ?? 0;
    scenarios.push({
      id: `prioritize-${milkOrDairy.canonicalName}`,
      actionType: "prioritize_use",
      title: `Prioritize existing ${milkOrDairy.name}`,
      subtitle: `${milkOrDairy.quantity} ${milkOrDairy.unit} available · ~${milkOrDairy.estimatedDaysOfSupply ?? "?"} days supply`,
      score: 79,
      scoreBreakdown: {
        spoilageRiskReduction: 24,
        inventoryUtilization: 15,
        nutritionSuitability: 10,
        purchaseAvoidance: 11,
        mealPlanCompatibility: 6,
        cookingEffort: 7,
        budgetImpact: 6,
      },
      ingredientsConsumed: [
        {
          name: milkOrDairy.name,
          canonicalName: milkOrDairy.canonicalName,
          quantity: Math.min(milkOrDairy.quantity, Math.round(milkOrDairy.dailyConsumptionRate * 2)),
          unit: milkOrDairy.unit,
        },
      ],
      newPurchasesRequired: [],
      wasteRiskBefore: avgRiskBefore,
      wasteRiskAfter: Math.max(0, avgRiskBefore - 11),
      wasteRiskDelta: -11,
      moneyAtRiskBeforeInr: predictedWasteValueInr,
      moneyAtRiskAfterInr: Math.max(0, predictedWasteValueInr - val),
      potentialSavingsInr: val,
      priceBasis: milkOrDairy.priceSource === "user_price" ? "actual_prices" : "estimated_assumptions",
      nutritionContribution: null,
      servings: householdSize,
      whyReasons: [
        `Current inventory (${milkOrDairy.quantity} ${milkOrDairy.unit}) covers ~${milkOrDairy.estimatedDaysOfSupply ?? 2} days at ${milkOrDairy.dailyConsumptionRate} ${milkOrDairy.unit}/day.`,
        "Finishing existing open stock before buying fresh prevents souring and saves money.",
      ],
      sevenDayImpact: `Uses ${milkOrDairy.name} within its shelf life and avoids mid-week spoilage.`,
    });
  }

  scenarios.sort((a, b) => b.score - a.score);

  const recommendedActions: KitchenIntelligenceReport["recommendedActions"] = scenarios
    .filter((s) => s.actionType !== "buy_item")
    .slice(0, 4)
    .map((s, idx) => ({
      id: s.id,
      priority: idx === 0 ? "urgent" : idx === 1 ? "high" : "smart",
      actionType: s.actionType,
      title: s.title,
      summary: s.sevenDayImpact,
      why: s.whyReasons,
      affectedIngredients: s.ingredientsConsumed.map((i) => i.canonicalName),
      recipeId: s.recipeId ?? null,
    }));

  // Rolling N-day forecast (7, 14, or 30 days)
  const forecast: ForecastDay[] = [];
  const today = new Date();
  const cookScenarios = scenarios.filter((s) => s.actionType === "cook_recipe");

  for (let d = 0; d < windowDays; d++) {
    const dateObj = new Date(today);
    dateObj.setDate(today.getDate() + d);
    const expiringToday: string[] = [];
    let remainingItemsCount = 0;
    let atRiskCount = 0;
    let wasteRiskDayInr = 0;
    let consumedRatioSum = 0;

    for (const item of safeItems) {
      const remainingQty = Math.max(0, item.quantity - item.dailyConsumptionRate * d);
      if (remainingQty > 0.01) remainingItemsCount += 1;
      const daysLeftAtD = item.daysRemaining != null ? item.daysRemaining - d : null;
      if (daysLeftAtD != null && daysLeftAtD <= 1 && daysLeftAtD >= 0 && remainingQty > 0.01) {
        expiringToday.push(item.name);
        atRiskCount += 1;
        if (item.unitPriceInr != null) wasteRiskDayInr += remainingQty * item.unitPriceInr;
      }
      if (item.quantity > 0) {
        consumedRatioSum += clamp((item.dailyConsumptionRate * (d + 1)) / item.quantity);
      }
    }

    forecast.push({
      dayOffset: d,
      date: dateObj.toISOString().slice(0, 10),
      label:
        d === 0
          ? "Today"
          : d === 1
            ? "Tomorrow"
            : dateObj.toLocaleDateString("en-IN", { weekday: "short", day: "numeric" }),
      remainingItemsCount,
      predictedConsumedQtyNormalized:
        safeItems.length > 0 ? Math.round((consumedRatioSum / safeItems.length) * 100) : 0,
      atRiskItemsCount: atRiskCount,
      estimatedWasteRiskInr: Math.round(wasteRiskDayInr),
      expiringItems: expiringToday,
      suggestedMeal: cookScenarios[d % Math.max(cookScenarios.length, 1)]?.title.replace(/^Cook | today$/g, "") ?? null,
    });
  }

  const potentiallyAvoidableWasteInr = Math.max(
    0,
    ...scenarios.filter((s) => s.potentialSavingsInr > 0).map((s) => s.potentialSavingsInr),
  );

  const inventoryHealthScore =
    allItems.length === 0
      ? 100
      : Math.max(10, Math.min(100, Math.round(100 - avgRiskBefore * 0.7 - expiredItems.length * 15)));

  return {
    generatedAt: new Date().toISOString(),
    windowDays,
    householdSize,
    inventoryHealthScore,
    totalItems: allItems.length,
    itemsAtRiskCount: attentionItems.length,
    expiredItemsCount: expiredItems.length,
    overstockedItems,
    attentionItems,
    allItems,
    metrics: {
      predictedWasteValueInr,
      potentiallyAvoidableWasteInr,
      actualMeasuredWasteInr,
      priceSourceLabel,
      hasActualPrices,
      hasConsumptionHistory,
    },
    recommendedActions,
    scenarios,
    forecast,
    foodSafetyNotice:
      "Spoilage risk tiers are operational kitchen planning estimates, not food-safety guarantees. Always inspect food, follow manufacturer expiry dates, and never consume expired or spoiled ingredients.",
  };
}

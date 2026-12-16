import type { RecipeImageJobStatus } from "@/db/schema";

export type { RecipeImageJobStatus } from "@/db/schema";

export type DietType =
  | "no_preference"
  | "vegetarian"
  | "vegan"
  | "eggetarian"
  | "pescatarian"
  | "jain"
  | "non_vegetarian";

export type DietTypeId = Exclude<DietType, "no_preference">;

export type NutritionGoalId =
  | "high_protein"
  | "muscle_building"
  | "weight_loss"
  | "low_calorie"
  | "low_carb"
  | "low_fat"
  | "low_sugar";

export type SpecializedDietId =
  | "keto"
  | "mediterranean"
  | "gluten_free"
  | "dairy_free";

export type AdditionalPreferenceId = "budget_friendly" | "quick_meals";

export interface DietProfile {
  dietaryTypes: string[]; // diet types (veg/vegan/...) or ["none"]
  nutritionGoals: string[]; // goal ids
  specialized: string[]; // specialized ids
  additional: string[]; // additional ids
}

export const EMPTY_DIET_PROFILE: DietProfile = {
  dietaryTypes: ["none"],
  nutritionGoals: [],
  specialized: [],
  additional: [],
};

export interface NutritionInfo {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium?: number;
  estimatedFiberSugar?: boolean;
  source?: "dataset" | "estimate";
}

export type ActivityLevel =
  | "sedentary"
  | "lightly_active"
  | "moderately_active"
  | "very_active"
  | "extremely_active";

export type FitnessGoal =
  | "maintain_weight"
  | "lose_weight"
  | "build_muscle"
  | "general_fitness"
  | "improve_balance";

export type MetabolicSex = "male" | "female" | "other";

export interface NutritionProfileInput {
  age: number;
  sex: MetabolicSex;
  heightCm: number;
  weightKg: number;
  targetWeightKg?: number | null;
  activityLevel: ActivityLevel;
  weeklyActivityDays?: number | null;
  fitnessGoal: FitnessGoal;
  dietTypes?: string[];
  specializedDiets?: string[];
  nutritionGoals?: string[];
  healthConditions?: string[];
  clinicianRestrictions?: string | null;
}

export interface NutritionBlueprint {
  bmr: number;
  tdee: number;
  dailyCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  waterLiters: number;
  macroPercentages: { protein: number; carbs: number; fat: number };
  rationale: string;
  goalAdjustmentNote: string;
  safetyWarnings: string[];
  medicalDisclaimer: string;
}

export type StorageType = "refrigerated" | "freezer" | "pantry" | "counter";
export type SpoilageRiskLevel = "expired" | "critical" | "high" | "moderate" | "low";

export type Difficulty = "easy" | "medium" | "hard";
export type MealType = "breakfast" | "lunch" | "dinner" | "snack" | "any";
export type CookingSkill = "beginner" | "intermediate" | "advanced";

export type IngredientStatus = "available" | "partial" | "missing";

export interface ScoreWeights {
  ingredientCoverage: number;
  pantryUtilization: number;
  missingIngredientPenalty: number;
  timeScore: number;
  preferenceScore: number;
  wasteReduction: number;
}

export const DEFAULT_SCORE_WEIGHTS: ScoreWeights = {
  ingredientCoverage: 0.45,
  pantryUtilization: 0.2,
  missingIngredientPenalty: 0.15,
  timeScore: 0.1,
  preferenceScore: 0.1,
  wasteReduction: 0.05,
};

export interface NormalizedIngredient {
  original: string;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
  category: string;
}

export interface PantryIngredientInput {
  name: string;
  quantity?: number;
  unit?: string;
  category?: string;
  expiryDate?: string | null;
  notes?: string | null;
}

export interface RecipeIngredientMatch {
  name: string;
  canonicalName: string;
  requiredQuantity: number;
  requiredUnit: string;
  availableQuantity: number;
  availableUnit: string;
  status: IngredientStatus;
  optional: boolean;
  ratio: number;
}

export interface ScoreBreakdown {
  ingredientCoverage: number;
  pantryUtilization: number;
  missingIngredientPenalty: number;
  timeScore: number;
  preferenceScore: number;
  wasteReductionScore: number;
  weighted: {
    ingredientCoverage: number;
    pantryUtilization: number;
    missingIngredientPenalty: number;
    timeScore: number;
    preferenceScore: number;
    wasteReduction: number;
  };
  finalScore: number;
}

export interface MatchResult {
  recipeId: number;
  score: number;
  category: "ready" | "almost" | "needs_shopping";
  ingredientCoverage: number;
  quantityCoverage: number;
  pantryUtilization: number;
  missingIngredients: RecipeIngredientMatch[];
  partialIngredients: RecipeIngredientMatch[];
  availableIngredients: RecipeIngredientMatch[];
  optionalMissing: RecipeIngredientMatch[];
  wasteReductionScore: number;
  scoreBreakdown: ScoreBreakdown;
  dietaryCompliance?: {
    passed: boolean;
    violations: Array<{ rule: string; message: string; severity: "hard" }>;
    why: string[];
    suitabilityScore: number;
  };
  explanationData: {
    availableCount: number;
    requiredCount: number;
    missingCount: number;
    partialCount: number;
    totalTime: number;
    usesExpiring: string[];
    preferenceHits: string[];
    dietWhy: string[];
    dietSuitability: number;
  };
  explanation: string;
}

export interface UserPreferencesInput {
  diet?: DietType;
  dietProfile?: DietProfile;
  cuisinePreferences?: string[];
  cookingSkill?: CookingSkill;
  maxCookingTime?: number;
  preferredMeal?: MealType;
  allergies?: string[];
  dislikedIngredients?: string[];
  equipment?: string[];
  scoreWeights?: Partial<ScoreWeights>;
}

export interface DetectedIngredientResult {
  name: string;
  canonicalName: string;
  confidence: number;
  estimatedQuantity: number;
  unit: string;
  needsConfirmation: boolean;
}

export interface SubstitutionSuggestion {
  substitute: string;
  canonicalName: string;
  ratio: number;
  quantity: number;
  unit: string;
  effect: string;
  confidence: number;
  context?: string | null;
  notes?: string | null;
}

export interface ParsedSearchIntent {
  ingredients: string[];
  diet?: DietType | null;
  mealType?: MealType | null;
  maxTime?: number | null;
  cuisine?: string | null;
  equipment?: string[];
  spiceLevel?: number | null;
  query: string;
  freeTextFilters: string[];
}

export interface RecipeWithDetails {
  id: number;
  name: string;
  description: string;
  cuisine: string;
  region?: string | null;
  mealType: string;
  difficulty: string;
  preparationTime: number;
  cookingTime: number;
  totalTime: number;
  servings: number;
  dietaryTags: string[];
  allergens: string[];
  equipment: string[];
  image: string | null;
  /** Durable AI image-generation state; pending while a photo is being made. */
  imageStatus?: RecipeImageJobStatus;
  nutrition: {
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    fiber?: number;
    sugar?: number;
    sodium?: number;
  } | null;
  estimatedCostInr?: number | null;
  spiceLevel: number;
  isAiGenerated: boolean;
  popularity: number;
  ingredients: Array<{
    id: number;
    name: string;
    canonicalName: string;
    quantity: number;
    unit: string;
    optional: boolean;
  }>;
  instructions: Array<{
    id: number;
    stepNumber: number;
    instruction: string;
  }>;
}

export interface RankedRecipe extends RecipeWithDetails {
  match: MatchResult;
}

export interface GeneratedRecipe {
  name: string;
  description: string;
  /** Verified dish photo resolved server-side (never supplied by the model). */
  image?: string;
  whyCreated: string;
  cuisine: string;
  /** Regional cuisine (e.g. "karnataka", "telangana") when applicable. */
  region?: string | null;
  mealType: string;
  difficulty: Difficulty;
  preparationTime: number;
  cookingTime: number;
  totalTime: number;
  servings: number;
  dietaryTags: string[];
  equipment: string[];
  ingredients: Array<{
    name: string;
    canonicalName: string;
    quantity: number;
    unit: string;
    optional: boolean;
    available: boolean;
  }>;
  instructions: string[];
  missingIngredients: string[];
  substitutions: Array<{ original: string; substitute: string; note: string }>;
  nutrition?: {
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    fiber?: number;
    sugar?: number;
    sodium?: number;
  };
}

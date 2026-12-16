import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull().default("Guest Chef"),
  email: varchar("email", { length: 255 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const ingredients = pgTable(
  "ingredients",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    canonicalName: varchar("canonical_name", { length: 120 }).notNull(),
    category: varchar("category", { length: 80 }).notNull().default("other"),
    defaultUnit: varchar("default_unit", { length: 40 }).notNull().default("count"),
    perishable: boolean("perishable").notNull().default(true),
    aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
  },
  (table) => [uniqueIndex("ingredients_canonical_idx").on(table.canonicalName)],
);

export const pantryItems = pgTable("pantry_items", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  ingredientId: integer("ingredient_id").references(() => ingredients.id, {
    onDelete: "set null",
  }),
  name: varchar("name", { length: 120 }).notNull(),
  canonicalName: varchar("canonical_name", { length: 120 }).notNull(),
  quantity: doublePrecision("quantity").notNull().default(1),
  unit: varchar("unit", { length: 40 }).notNull().default("count"),
  category: varchar("category", { length: 80 }).notNull().default("other"),
  expiryDate: date("expiry_date"),
  purchaseDate: date("purchase_date"),
  storageType: varchar("storage_type", { length: 40 }).notNull().default("refrigerated"),
  purchasePrice: doublePrecision("purchase_price"),
  supplier: varchar("supplier", { length: 120 }),
  dailyConsumptionRate: doublePrecision("daily_consumption_rate"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const recipes = pgTable("recipes", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description").notNull(),
  cuisine: varchar("cuisine", { length: 80 }).notNull(),
  region: varchar("region", { length: 80 }),
  mealType: varchar("meal_type", { length: 40 }).notNull(),
  difficulty: varchar("difficulty", { length: 20 }).notNull().default("easy"),
  preparationTime: integer("preparation_time").notNull().default(10),
  cookingTime: integer("cooking_time").notNull().default(15),
  totalTime: integer("total_time").notNull().default(25),
  servings: integer("servings").notNull().default(2),
  dietaryTags: jsonb("dietary_tags").$type<string[]>().notNull().default([]),
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  equipment: jsonb("equipment").$type<string[]>().notNull().default([]),
  image: text("image"),
  nutrition: jsonb("nutrition").$type<{
    calories?: number;
    protein?: number;
    carbs?: number;
    fat?: number;
    fiber?: number;
    sugar?: number;
    sodium?: number;
  }>(),
  estimatedCostInr: doublePrecision("estimated_cost_inr"),
  spiceLevel: integer("spice_level").notNull().default(0),
  isAiGenerated: boolean("is_ai_generated").notNull().default(false),
  popularity: integer("popularity").notNull().default(50),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const recipeIngredients = pgTable("recipe_ingredients", {
  id: serial("id").primaryKey(),
  recipeId: integer("recipe_id")
    .notNull()
    .references(() => recipes.id, { onDelete: "cascade" }),
  ingredientId: integer("ingredient_id").references(() => ingredients.id, {
    onDelete: "set null",
  }),
  name: varchar("name", { length: 120 }).notNull(),
  canonicalName: varchar("canonical_name", { length: 120 }).notNull(),
  quantity: doublePrecision("quantity").notNull().default(1),
  unit: varchar("unit", { length: 40 }).notNull().default("count"),
  optional: boolean("optional").notNull().default(false),
});

export const recipeInstructions = pgTable("recipe_instructions", {
  id: serial("id").primaryKey(),
  recipeId: integer("recipe_id")
    .notNull()
    .references(() => recipes.id, { onDelete: "cascade" }),
  stepNumber: integer("step_number").notNull(),
  instruction: text("instruction").notNull(),
});

export const userPreferences = pgTable("user_preferences", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })
    .unique(),
  diet: varchar("diet", { length: 40 }).notNull().default("no_preference"),
  cuisinePreferences: jsonb("cuisine_preferences").$type<string[]>().notNull().default([]),
  cookingSkill: varchar("cooking_skill", { length: 20 }).notNull().default("beginner"),
  maxCookingTime: integer("max_cooking_time").notNull().default(60),
  preferredMeal: varchar("preferred_meal", { length: 40 }).notNull().default("any"),
  allergies: jsonb("allergies").$type<string[]>().notNull().default([]),
  dislikedIngredients: jsonb("disliked_ingredients")
    .$type<string[]>()
    .notNull()
    .default([]),
  equipment: jsonb("equipment")
    .$type<string[]>()
    .notNull()
    .default(["stove", "microwave", "oven"]),
  scoreWeights: jsonb("score_weights").$type<{
    ingredientCoverage: number;
    pantryUtilization: number;
    missingIngredientPenalty: number;
    timeScore: number;
    preferenceScore: number;
    wasteReduction: number;
  }>(),
  dietPreferences: jsonb("diet_preferences").$type<{
    dietaryTypes: string[];
    nutritionGoals: string[];
    specialized: string[];
    additional: string[];
  }>(),
  healthConditions: jsonb("health_conditions").$type<string[]>().notNull().default([]),
  intolerances: jsonb("intolerances").$type<string[]>().notNull().default([]),
  healthNotes: text("health_notes"),
  clinicianRestrictions: text("clinician_restrictions"),
  householdSize: integer("household_size").notNull().default(2),
  preferredSpiceLevel: integer("preferred_spice_level").notNull().default(2),
  dailyBudgetInr: doublePrecision("daily_budget_inr"),
  mealsPerDay: integer("meals_per_day").notNull().default(4),
  weeklyPlanEnabled: boolean("weekly_plan_enabled").notNull().default(false),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  onboardingCompletedAt: timestamp("onboarding_completed_at"),
});

export const favoriteRecipes = pgTable(
  "favorite_recipes",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("favorite_user_recipe_idx").on(table.userId, table.recipeId)],
);

export const cookingHistory = pgTable("cooking_history", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  recipeId: integer("recipe_id")
    .notNull()
    .references(() => recipes.id, { onDelete: "cascade" }),
  action: varchar("action", { length: 40 }).notNull().default("viewed"),
  rating: integer("rating"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const shoppingLists = pgTable("shopping_lists", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull().default("My Shopping List"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const shoppingListItems = pgTable("shopping_list_items", {
  id: serial("id").primaryKey(),
  shoppingListId: integer("shopping_list_id")
    .notNull()
    .references(() => shoppingLists.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
  canonicalName: varchar("canonical_name", { length: 120 }).notNull(),
  quantity: doublePrecision("quantity").notNull().default(1),
  unit: varchar("unit", { length: 40 }).notNull().default("count"),
  category: varchar("category", { length: 80 }).notNull().default("other"),
  completed: boolean("completed").notNull().default(false),
  recipeId: integer("recipe_id").references(() => recipes.id, {
    onDelete: "set null",
  }),
});

export const ingredientSubstitutions = pgTable("ingredient_substitutions", {
  id: serial("id").primaryKey(),
  ingredientCanonical: varchar("ingredient_canonical", { length: 120 }).notNull(),
  substituteCanonical: varchar("substitute_canonical", { length: 120 }).notNull(),
  ratio: doublePrecision("ratio").notNull().default(1),
  context: varchar("context", { length: 120 }),
  effect: text("effect"),
  confidence: real("confidence").notNull().default(0.8),
  notes: text("notes"),
});

export const imageScans = pgTable("image_scans", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  imageName: varchar("image_name", { length: 255 }),
  status: varchar("status", { length: 40 }).notNull().default("pending"),
  rawResponse: jsonb("raw_response"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const detectedIngredients = pgTable("detected_ingredients", {
  id: serial("id").primaryKey(),
  scanId: integer("scan_id")
    .notNull()
    .references(() => imageScans.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
  canonicalName: varchar("canonical_name", { length: 120 }).notNull(),
  confidence: real("confidence").notNull(),
  estimatedQuantity: doublePrecision("estimated_quantity").default(1),
  unit: varchar("unit", { length: 40 }).default("count"),
  confirmed: boolean("confirmed").default(false),
});

export const aiRecipes = pgTable("ai_recipes", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  recipeId: integer("recipe_id").references(() => recipes.id, {
    onDelete: "set null",
  }),
  prompt: text("prompt"),
  generatedData: jsonb("generated_data").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Durable AI recipe-image generation jobs. One row per recipe (unique
 * recipe_id prevents duplicate jobs). The worker claims due rows with
 * SELECT … FOR UPDATE SKIP LOCKED so concurrent workers never process the
 * same job twice.
 */
export const recipeImageJobs = pgTable(
  "recipe_image_jobs",
  {
    id: serial("id").primaryKey(),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" })
      .unique(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    nextAttemptAt: timestamp("next_attempt_at"),
    lastError: text("last_error"),
    model: varchar("model", { length: 80 }),
    imageUrl: text("image_url"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("recipe_image_jobs_status_idx").on(table.status, table.nextAttemptAt)],
);

export type User = typeof users.$inferSelect;
export type Ingredient = typeof ingredients.$inferSelect;
export type PantryItem = typeof pantryItems.$inferSelect;
export type Recipe = typeof recipes.$inferSelect;
export type RecipeIngredient = typeof recipeIngredients.$inferSelect;
export type RecipeInstruction = typeof recipeInstructions.$inferSelect;
export type UserPreference = typeof userPreferences.$inferSelect;
export type ShoppingListItem = typeof shoppingListItems.$inferSelect;
export const userNutritionProfiles = pgTable("user_nutrition_profiles", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })
    .unique(),
  age: integer("age").notNull().default(28),
  sex: varchar("sex", { length: 20 }).notNull().default("other"),
  heightCm: doublePrecision("height_cm").notNull().default(170),
  weightKg: doublePrecision("weight_kg").notNull().default(68),
  targetWeightKg: doublePrecision("target_weight_kg"),
  activityLevel: varchar("activity_level", { length: 30 }).notNull().default("moderately_active"),
  weeklyActivityDays: integer("weekly_activity_days").default(3),
  fitnessGoal: varchar("fitness_goal", { length: 40 }).notNull().default("maintain_weight"),
  bmr: integer("bmr").notNull().default(1600),
  tdee: integer("tdee").notNull().default(2100),
  dailyCalories: integer("daily_calories").notNull().default(2100),
  proteinG: integer("protein_g").notNull().default(110),
  carbsG: integer("carbs_g").notNull().default(230),
  fatG: integer("fat_g").notNull().default(65),
  fiberG: integer("fiber_g").notNull().default(28),
  waterLiters: doublePrecision("water_liters").notNull().default(2.3),
  rationale: text("rationale"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const mealPlans = pgTable(
  "meal_plans",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 160 }).notNull().default("My Weekly Menu"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    householdSize: integer("household_size").notNull().default(2),
    dailyCalorieTarget: integer("daily_calorie_target").notNull().default(2000),
    status: varchar("status", { length: 30 }).notNull().default("active"),
    summary: jsonb("summary").$type<{
      shoppingList?: Array<{
        name: string;
        canonicalName: string;
        quantity: number;
        unit: string;
        category: string;
        inPantry: boolean;
        estimatedCostInr?: number | null;
      }>;
      reuseSuggestions?: string[];
      estimatedWeeklyCostInr?: number | null;
      costNote?: string;
    }>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("meal_plans_user_idx").on(table.userId, table.createdAt)],
);

export const mealPlanItems = pgTable(
  "meal_plan_items",
  {
    id: serial("id").primaryKey(),
    mealPlanId: integer("meal_plan_id")
      .notNull()
      .references(() => mealPlans.id, { onDelete: "cascade" }),
    dayOfWeek: varchar("day_of_week", { length: 20 }).notNull(),
    dayIndex: integer("day_index").notNull(),
    mealSlot: varchar("meal_slot", { length: 20 }).notNull(),
    recipeId: integer("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    recipeSnapshot: jsonb("recipe_snapshot")
      .$type<{
        name: string;
        description: string;
        cuisine: string;
        region?: string | null;
        totalTime: number;
        difficulty: string;
        servings: number;
        image: string | null;
        dietaryTags: string[];
        nutrition: {
          calories: number;
          protein: number;
          carbs: number;
          fat: number;
          fiber: number;
          sugar: number;
          sodium?: number;
        };
        ingredients: Array<{ name: string; canonicalName: string; quantity: number; unit: string; optional?: boolean }>;
        instructions: string[];
      }>()
      .notNull(),
    servings: integer("servings").notNull().default(2),
    completed: boolean("completed").notNull().default(false),
    completedAt: timestamp("completed_at"),
  },
  (table) => [index("meal_plan_items_plan_idx").on(table.mealPlanId, table.dayIndex)],
);

export const inventoryTransactions = pgTable(
  "inventory_transactions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    pantryItemId: integer("pantry_item_id").references(() => pantryItems.id, {
      onDelete: "set null",
    }),
    canonicalName: varchar("canonical_name", { length: 120 }).notNull(),
    itemName: varchar("item_name", { length: 120 }).notNull(),
    transactionType: varchar("transaction_type", { length: 24 }).notNull(),
    quantity: doublePrecision("quantity").notNull(),
    unit: varchar("unit", { length: 40 }).notNull().default("count"),
    unitPrice: doublePrecision("unit_price"),
    totalCost: doublePrecision("total_cost"),
    notes: text("notes"),
    occurredAt: timestamp("occurred_at").defaultNow().notNull(),
  },
  (table) => [index("inventory_tx_user_idx").on(table.userId, table.canonicalName, table.occurredAt)],
);

export const kitchenIntelligenceFeedback = pgTable(
  "kitchen_intelligence_feedback",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actionId: varchar("action_id", { length: 120 }).notNull(),
    actionType: varchar("action_type", { length: 40 }).notNull(),
    recommendationTitle: varchar("recommendation_title", { length: 200 }).notNull(),
    feedback: varchar("feedback", { length: 40 }).notNull(),
    affectedIngredients: jsonb("affected_ingredients").$type<string[]>().notNull().default([]),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("ki_feedback_user_idx").on(table.userId, table.createdAt)],
);

export const kitchenIntelligenceReports = pgTable(
  "kitchen_intelligence_reports",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    windowDays: integer("window_days").notNull().default(7),
    reportData: jsonb("report_data").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("ki_reports_user_idx").on(table.userId, table.createdAt)],
);

export type RecipeImageJob = typeof recipeImageJobs.$inferSelect;
export type RecipeImageJobStatus = "pending" | "processing" | "completed" | "failed";
export type UserNutritionProfile = typeof userNutritionProfiles.$inferSelect;
export type MealPlan = typeof mealPlans.$inferSelect;
export type MealPlanItem = typeof mealPlanItems.$inferSelect;
export type InventoryTransaction = typeof inventoryTransactions.$inferSelect;
export type KitchenIntelligenceFeedback = typeof kitchenIntelligenceFeedback.$inferSelect;

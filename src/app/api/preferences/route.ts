import { db } from "@/db";
import { userNutritionProfiles, userPreferences } from "@/db/schema";
import { detectPreferenceConflicts } from "@/lib/diet/health-rules";
import { calculateNutritionBlueprint } from "@/lib/nutrition/calculator";
import { ensureDemoUser } from "@/lib/user";
import {
  DEFAULT_SCORE_WEIGHTS,
  type ActivityLevel,
  type FitnessGoal,
  type MetabolicSex,
} from "@/types";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const nutritionSchema = z
  .object({
    age: z.number().int().min(14).max(100),
    sex: z.enum(["male", "female", "other"]),
    heightCm: z.number().min(120).max(230),
    weightKg: z.number().min(30).max(250),
    targetWeightKg: z.number().min(30).max(250).nullable().optional(),
    activityLevel: z.enum([
      "sedentary",
      "lightly_active",
      "moderately_active",
      "very_active",
      "extremely_active",
    ]),
    weeklyActivityDays: z.number().int().min(0).max(7).nullable().optional(),
    fitnessGoal: z.enum([
      "maintain_weight",
      "lose_weight",
      "build_muscle",
      "general_fitness",
      "improve_balance",
    ]),
  })
  .optional();

const schema = z.object({
  diet: z.string().optional(),
  cuisinePreferences: z.array(z.string()).optional(),
  cookingSkill: z.string().optional(),
  maxCookingTime: z.number().int().min(5).max(240).optional(),
  preferredMeal: z.string().optional(),
  allergies: z.array(z.string()).optional(),
  intolerances: z.array(z.string()).optional(),
  dislikedIngredients: z.array(z.string()).optional(),
  equipment: z.array(z.string()).optional(),
  healthConditions: z.array(z.string()).optional(),
  healthNotes: z.string().max(1000).nullable().optional(),
  clinicianRestrictions: z.string().max(1000).nullable().optional(),
  householdSize: z.number().int().min(1).max(20).optional(),
  preferredSpiceLevel: z.number().int().min(0).max(3).optional(),
  dailyBudgetInr: z.number().min(0).max(50000).nullable().optional(),
  mealsPerDay: z.number().int().min(1).max(6).optional(),
  weeklyPlanEnabled: z.boolean().optional(),
  onboardingCompleted: z.boolean().optional(),
  dietPreferences: z
    .object({
      dietaryTypes: z.array(z.string()),
      nutritionGoals: z.array(z.string()),
      specialized: z.array(z.string()),
      additional: z.array(z.string()),
    })
    .optional(),
  scoreWeights: z
    .object({
      ingredientCoverage: z.number(),
      pantryUtilization: z.number(),
      missingIngredientPenalty: z.number(),
      timeScore: z.number(),
      preferenceScore: z.number(),
      wasteReduction: z.number(),
    })
    .optional(),
  nutritionProfile: nutritionSchema,
});

export async function GET() {
  try {
    const user = await ensureDemoUser();
    const [prefs] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id))
      .limit(1);

    const [nutritionProfile] = await db
      .select()
      .from(userNutritionProfiles)
      .where(eq(userNutritionProfiles.userId, user.id))
      .limit(1);

    return NextResponse.json({
      preferences: prefs ?? {
        diet: "no_preference",
        cuisinePreferences: [],
        cookingSkill: "beginner",
        maxCookingTime: 45,
        preferredMeal: "any",
        allergies: [],
        intolerances: [],
        dislikedIngredients: [],
        equipment: ["stove", "oven", "microwave"],
        healthConditions: [],
        healthNotes: null,
        clinicianRestrictions: null,
        householdSize: 2,
        preferredSpiceLevel: 2,
        dailyBudgetInr: null,
        mealsPerDay: 4,
        weeklyPlanEnabled: false,
        onboardingCompleted: false,
        scoreWeights: DEFAULT_SCORE_WEIGHTS,
      },
      nutritionProfile: nutritionProfile ?? null,
    });
  } catch (error) {
    console.error("GET /api/preferences failed");
    void error;
    return NextResponse.json({ error: "Failed to load preferences" }, { status: 500 });
  }
}

async function upsertPreferences(request: Request) {
  try {
    const user = await ensureDemoUser();
    const body = schema.parse(await request.json());

    const [existing] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id))
      .limit(1);

    // Auto-enforce celiac -> gluten_free and lactose_intolerance -> dairy_free in specialized diets
    const healthConditions = body.healthConditions ?? existing?.healthConditions ?? [];
    const baseDietPrefs = body.dietPreferences ?? existing?.dietPreferences ?? {
      dietaryTypes: ["none"],
      nutritionGoals: [],
      specialized: [],
      additional: [],
    };
    const specializedSet = new Set(baseDietPrefs.specialized ?? []);
    if (healthConditions.includes("celiac")) specializedSet.add("gluten_free");
    if (healthConditions.includes("lactose_intolerance")) specializedSet.add("dairy_free");

    const finalDietPrefs = {
      dietaryTypes: baseDietPrefs.dietaryTypes?.length ? baseDietPrefs.dietaryTypes : ["none"],
      nutritionGoals: baseDietPrefs.nutritionGoals ?? [],
      specialized: [...specializedSet],
      additional: baseDietPrefs.additional ?? [],
    };

    const primaryDiet =
      finalDietPrefs.dietaryTypes.find((t) => t !== "none") ??
      body.diet ??
      existing?.diet ??
      "no_preference";

    const conflicts = detectPreferenceConflicts({
      primaryDiet,
      specialized: finalDietPrefs.specialized,
      nutritionGoals: finalDietPrefs.nutritionGoals,
      healthConditions,
    });

    const completedAt =
      body.onboardingCompleted === true
        ? existing?.onboardingCompletedAt ?? new Date()
        : existing?.onboardingCompletedAt ?? null;

    let savedPrefs;
    if (existing) {
      const [updated] = await db
        .update(userPreferences)
        .set({
          diet: body.diet ?? primaryDiet,
          dietPreferences: finalDietPrefs,
          cuisinePreferences: body.cuisinePreferences ?? existing.cuisinePreferences,
          cookingSkill: body.cookingSkill ?? existing.cookingSkill,
          maxCookingTime: body.maxCookingTime ?? existing.maxCookingTime,
          preferredMeal: body.preferredMeal ?? existing.preferredMeal,
          allergies: body.allergies ?? existing.allergies,
          intolerances: body.intolerances ?? existing.intolerances,
          dislikedIngredients: body.dislikedIngredients ?? existing.dislikedIngredients,
          equipment: body.equipment ?? existing.equipment,
          healthConditions,
          healthNotes: body.healthNotes !== undefined ? body.healthNotes : existing.healthNotes,
          clinicianRestrictions:
            body.clinicianRestrictions !== undefined
              ? body.clinicianRestrictions
              : existing.clinicianRestrictions,
          householdSize: body.householdSize ?? existing.householdSize,
          preferredSpiceLevel: body.preferredSpiceLevel ?? existing.preferredSpiceLevel,
          dailyBudgetInr:
            body.dailyBudgetInr !== undefined ? body.dailyBudgetInr : existing.dailyBudgetInr,
          mealsPerDay: body.mealsPerDay ?? existing.mealsPerDay,
          weeklyPlanEnabled: body.weeklyPlanEnabled ?? existing.weeklyPlanEnabled,
          onboardingCompleted: body.onboardingCompleted ?? existing.onboardingCompleted,
          onboardingCompletedAt: completedAt,
          scoreWeights: body.scoreWeights ?? existing.scoreWeights,
        })
        .where(eq(userPreferences.id, existing.id))
        .returning();
      savedPrefs = updated;
    } else {
      const [created] = await db
        .insert(userPreferences)
        .values({
          userId: user.id,
          diet: body.diet ?? primaryDiet,
          cuisinePreferences: body.cuisinePreferences ?? [],
          cookingSkill: body.cookingSkill ?? "beginner",
          maxCookingTime: body.maxCookingTime ?? 45,
          preferredMeal: body.preferredMeal ?? "any",
          allergies: body.allergies ?? [],
          intolerances: body.intolerances ?? [],
          dislikedIngredients: body.dislikedIngredients ?? [],
          equipment: body.equipment ?? ["stove", "oven", "microwave"],
          dietPreferences: finalDietPrefs,
          healthConditions,
          healthNotes: body.healthNotes ?? null,
          clinicianRestrictions: body.clinicianRestrictions ?? null,
          householdSize: body.householdSize ?? 2,
          preferredSpiceLevel: body.preferredSpiceLevel ?? 2,
          dailyBudgetInr: body.dailyBudgetInr ?? null,
          mealsPerDay: body.mealsPerDay ?? 4,
          weeklyPlanEnabled: body.weeklyPlanEnabled ?? false,
          onboardingCompleted: body.onboardingCompleted ?? false,
          onboardingCompletedAt: completedAt,
          scoreWeights: body.scoreWeights ?? DEFAULT_SCORE_WEIGHTS,
        })
        .returning();
      savedPrefs = created;
    }

    // Persist nutrition profile & computed blueprint if provided
    let savedNutrition = null;
    if (body.nutritionProfile) {
      const np = body.nutritionProfile;
      const blueprint = calculateNutritionBlueprint({
        age: np.age,
        sex: np.sex as MetabolicSex,
        heightCm: np.heightCm,
        weightKg: np.weightKg,
        targetWeightKg: np.targetWeightKg ?? null,
        activityLevel: np.activityLevel as ActivityLevel,
        weeklyActivityDays: np.weeklyActivityDays ?? null,
        fitnessGoal: np.fitnessGoal as FitnessGoal,
        dietTypes: finalDietPrefs.dietaryTypes,
        specializedDiets: finalDietPrefs.specialized,
        nutritionGoals: finalDietPrefs.nutritionGoals,
        healthConditions,
        clinicianRestrictions: savedPrefs.clinicianRestrictions,
      });

      const [existingNp] = await db
        .select()
        .from(userNutritionProfiles)
        .where(eq(userNutritionProfiles.userId, user.id))
        .limit(1);

      const values = {
        age: np.age,
        sex: np.sex,
        heightCm: np.heightCm,
        weightKg: np.weightKg,
        targetWeightKg: np.targetWeightKg ?? null,
        activityLevel: np.activityLevel,
        weeklyActivityDays: np.weeklyActivityDays ?? 3,
        fitnessGoal: np.fitnessGoal,
        bmr: blueprint.bmr,
        tdee: blueprint.tdee,
        dailyCalories: blueprint.dailyCalories,
        proteinG: blueprint.proteinG,
        carbsG: blueprint.carbsG,
        fatG: blueprint.fatG,
        fiberG: blueprint.fiberG,
        waterLiters: blueprint.waterLiters,
        rationale: blueprint.rationale,
        updatedAt: new Date(),
      };

      if (existingNp) {
        const [u] = await db
          .update(userNutritionProfiles)
          .set(values)
          .where(eq(userNutritionProfiles.id, existingNp.id))
          .returning();
        savedNutrition = u;
      } else {
        const [c] = await db
          .insert(userNutritionProfiles)
          .values({ userId: user.id, ...values })
          .returning();
        savedNutrition = c;
      }
    }

    return NextResponse.json({
      preferences: savedPrefs,
      nutritionProfile: savedNutrition,
      conflicts,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    console.error("Failed to save preferences");
    return NextResponse.json({ error: "Failed to save preferences" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return upsertPreferences(request);
}

export async function PATCH(request: Request) {
  return upsertPreferences(request);
}

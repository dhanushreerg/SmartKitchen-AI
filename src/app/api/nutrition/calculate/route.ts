import { db } from "@/db";
import { userNutritionProfiles, userPreferences } from "@/db/schema";
import { calculateNutritionBlueprint } from "@/lib/nutrition/calculator";
import { ensureDemoUser } from "@/lib/user";
import type { ActivityLevel, FitnessGoal, MetabolicSex } from "@/types";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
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
  dietTypes: z.array(z.string()).optional(),
  specializedDiets: z.array(z.string()).optional(),
  nutritionGoals: z.array(z.string()).optional(),
  healthConditions: z.array(z.string()).optional(),
  clinicianRestrictions: z.string().nullable().optional(),
  save: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const user = await ensureDemoUser();

    const [prefs] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id))
      .limit(1);

    const blueprint = calculateNutritionBlueprint({
      age: body.age,
      sex: body.sex as MetabolicSex,
      heightCm: body.heightCm,
      weightKg: body.weightKg,
      targetWeightKg: body.targetWeightKg ?? null,
      activityLevel: body.activityLevel as ActivityLevel,
      weeklyActivityDays: body.weeklyActivityDays ?? null,
      fitnessGoal: body.fitnessGoal as FitnessGoal,
      dietTypes: body.dietTypes ?? prefs?.dietPreferences?.dietaryTypes ?? ["none"],
      specializedDiets: body.specializedDiets ?? prefs?.dietPreferences?.specialized ?? [],
      nutritionGoals: body.nutritionGoals ?? prefs?.dietPreferences?.nutritionGoals ?? [],
      healthConditions: body.healthConditions ?? prefs?.healthConditions ?? [],
      clinicianRestrictions: body.clinicianRestrictions ?? prefs?.clinicianRestrictions ?? null,
    });

    if (body.save) {
      const [existing] = await db
        .select()
        .from(userNutritionProfiles)
        .where(eq(userNutritionProfiles.userId, user.id))
        .limit(1);

      const values = {
        age: body.age,
        sex: body.sex,
        heightCm: body.heightCm,
        weightKg: body.weightKg,
        targetWeightKg: body.targetWeightKg ?? null,
        activityLevel: body.activityLevel,
        weeklyActivityDays: body.weeklyActivityDays ?? 3,
        fitnessGoal: body.fitnessGoal,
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

      if (existing) {
        await db
          .update(userNutritionProfiles)
          .set(values)
          .where(eq(userNutritionProfiles.id, existing.id));
      } else {
        await db.insert(userNutritionProfiles).values({ userId: user.id, ...values });
      }
    }

    return NextResponse.json({ blueprint, saved: Boolean(body.save) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to calculate nutrition targets" }, { status: 500 });
  }
}

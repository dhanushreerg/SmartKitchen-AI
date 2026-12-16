import { db } from "@/db";
import { userNutritionProfiles, userPreferences } from "@/db/schema";
import { calculateNutritionBlueprint } from "@/lib/nutrition/calculator";
import { ensureDemoUser } from "@/lib/user";
import type { ActivityLevel, FitnessGoal, MetabolicSex } from "@/types";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await ensureDemoUser();
    const [profile] = await db
      .select()
      .from(userNutritionProfiles)
      .where(eq(userNutritionProfiles.userId, user.id))
      .limit(1);

    const [prefs] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id))
      .limit(1);

    if (!profile) {
      return NextResponse.json({ profile: null, blueprint: null });
    }

    const blueprint = calculateNutritionBlueprint({
      age: profile.age,
      sex: profile.sex as MetabolicSex,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
      targetWeightKg: profile.targetWeightKg,
      activityLevel: profile.activityLevel as ActivityLevel,
      weeklyActivityDays: profile.weeklyActivityDays,
      fitnessGoal: profile.fitnessGoal as FitnessGoal,
      dietTypes: prefs?.dietPreferences?.dietaryTypes ?? ["none"],
      specializedDiets: prefs?.dietPreferences?.specialized ?? [],
      nutritionGoals: prefs?.dietPreferences?.nutritionGoals ?? [],
      healthConditions: prefs?.healthConditions ?? [],
      clinicianRestrictions: prefs?.clinicianRestrictions ?? null,
    });

    return NextResponse.json({ profile, blueprint });
  } catch {
    return NextResponse.json({ error: "Failed to load nutrition profile" }, { status: 500 });
  }
}

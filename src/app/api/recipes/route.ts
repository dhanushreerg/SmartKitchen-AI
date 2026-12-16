import { getAllRecipesWithDetails } from "@/lib/recipes/service";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const recipes = await getAllRecipesWithDetails();
    return NextResponse.json({ recipes, count: recipes.length });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to load recipes" }, { status: 500 });
  }
}

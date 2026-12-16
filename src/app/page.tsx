import { LandingPage } from "@/components/home/landing";
import { seedDatabase } from "@/db/seed";
import {
  buildInspirationRecipes,
  FALLBACK_INSPIRATION_RECIPES,
} from "@/lib/recipes/images";
import { getAllRecipesWithDetails } from "@/lib/recipes/service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let inspirationRecipes = FALLBACK_INSPIRATION_RECIPES;

  try {
    await seedDatabase(false);
    const dbRecipes = await getAllRecipesWithDetails();
    inspirationRecipes = buildInspirationRecipes(dbRecipes);
  } catch (error) {
    console.error("HomePage recipe preview fallback active:", error);
  }

  return <LandingPage inspirationRecipes={inspirationRecipes} />;
}

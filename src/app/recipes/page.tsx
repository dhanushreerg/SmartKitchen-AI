import { RecipesClient } from "@/components/recipes/recipes-client";
import { seedDatabase } from "@/db/seed";

export const dynamic = "force-dynamic";

export default async function RecipesPage() {
  // Ensure the recipe catalogue exists on first visit (idempotent).
  await seedDatabase(false).catch((error) => console.error("Recipe seed skipped:", error));

  return <RecipesClient />;
}

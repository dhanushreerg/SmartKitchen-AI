import { RecipeImageAdmin } from "@/components/admin/recipe-image-admin";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Recipe Images Admin — SmartKitchen AI",
  description: "Inspect and manage AI recipe image generation jobs.",
};

export default function AdminImagesPage() {
  return <RecipeImageAdmin />;
}

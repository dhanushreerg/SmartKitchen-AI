"use client";

import { SavedRecipeCard, type SavedRecipe } from "@/components/favorites/saved-recipe-card";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingAnimation } from "@/components/shared/motion";
import { PageHeader, PageLayout } from "@/components/shared/page-layout";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import { AnimatePresence } from "framer-motion";
import { Compass } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export function FavoritesClient() {
  const [favorites, setFavorites] = useState<SavedRecipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ favorites: SavedRecipe[] }>("/api/favorites");
      setFavorites(data.favorites);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your favorites.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function removeFavorite(recipe: SavedRecipe) {
    setFavorites((prev) => prev.filter((f) => f.id !== recipe.id));
    try {
      await api("/api/favorites", {
        method: "POST",
        body: JSON.stringify({ recipeId: recipe.id, action: "unfavorite" }),
      });
    } catch {
      setError("Couldn't remove that favorite. Refreshing…");
      await load();
    }
  }

  return (
    <PageLayout>
      <PageHeader
        eyebrow="Favorites"
        title="Your saved recipes"
        description="Every dish you save teaches SmartKitchen what you love, and nudges future recommendations toward it."
        actions={
          <Link href="/recipes">
            <Button variant="outline">
              <Compass className="h-4 w-4 text-brand-deep" aria-hidden="true" /> Explore more recipes
            </Button>
          </Link>
        }
      />

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingAnimation label="Gathering your favorites…" className="py-10" />
      ) : favorites.length === 0 ? (
        <EmptyState
          kind="favorites"
          title="No favorites yet"
          description="Tap the heart on any recipe to save it here for quick access."
          actions={
            <Link href="/recipes">
              <Button>Browse recipes</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence initial={false}>
            {favorites.map((recipe) => (
              <SavedRecipeCard key={recipe.id} recipe={recipe} onRemove={removeFavorite} />
            ))}
          </AnimatePresence>
        </div>
      )}
    </PageLayout>
  );
}

"use client";

import { Badge } from "@/components/ui/badge";
import { RecipeImage } from "@/lib/recipes/RecipeImage";
import type { RecipeImageJobStatus } from "@/types";
import { cn, titleCase } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import { Clock, Heart } from "lucide-react";
import Link from "next/link";

export interface SavedRecipe {
  id: number;
  name: string;
  description: string;
  cuisine: string;
  difficulty: string;
  totalTime: number;
  image: string | null;
  imageStatus?: RecipeImageJobStatus;
  dietaryTags: string[];
  isAiGenerated: boolean;
}

/** Saved-recipe presentation shared by Favorites and the Chef Profile. */
export function SavedRecipeCard({
  recipe,
  onRemove,
  className,
}: {
  recipe: SavedRecipe;
  onRemove?: (recipe: SavedRecipe) => void;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.article
      layout
      initial={reduce ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
      whileHover={reduce ? undefined : { y: -4 }}
      transition={{ type: "spring", stiffness: 380, damping: 28 }}
      className={cn(
        "group flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-ivory shadow-[0_10px_28px_rgba(48,35,29,0.05)] transition-shadow hover:shadow-[0_18px_40px_rgba(244,123,67,0.14)]",
        className,
      )}
    >
      <Link href={`/recipes/${recipe.id}`} className="relative block h-40 overflow-hidden bg-peach/40">
        <RecipeImage
          recipe={{ id: recipe.id, name: recipe.name, cuisine: recipe.cuisine, image: recipe.image }}
          alt={recipe.name}
          loading="lazy"
          status={recipe.imageStatus}
          recipeId={recipe.id}
          compact
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        {recipe.isAiGenerated && (
          <Badge variant="purple" className="absolute top-3 left-3 bg-ivory/95">
            AI Generated
          </Badge>
        )}
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div>
          <Link href={`/recipes/${recipe.id}`}>
            <h3 className="text-base font-bold text-ink transition-colors group-hover:text-brand-deep">
              {recipe.name}
            </h3>
          </Link>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{recipe.description}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="info">
            <Clock className="mr-1 h-3 w-3" aria-hidden="true" /> {recipe.totalTime} min
          </Badge>
          <Badge>{titleCase(recipe.difficulty)}</Badge>
          {recipe.dietaryTags.slice(0, 1).map((tag) => (
            <Badge key={tag} variant="success">
              {titleCase(tag)}
            </Badge>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-line-soft pt-3">
          <Link href={`/recipes/${recipe.id}`} className="text-xs font-bold text-brand-deep">
            View recipe →
          </Link>
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(recipe)}
              aria-label={`Remove ${recipe.name} from favorites`}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-2xl text-brand-deep transition hover:bg-peach/50"
            >
              <Heart className="h-4 w-4 fill-brand-deep" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </motion.article>
  );
}

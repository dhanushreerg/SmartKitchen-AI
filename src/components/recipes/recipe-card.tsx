import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { RecipeImage } from "@/lib/recipes/RecipeImage";
import { formatPercent, titleCase } from "@/lib/utils";
import type { RankedRecipe } from "@/types";
import { Clock, Flame, Gauge, Sparkles } from "lucide-react";
import Link from "next/link";

export function MatchRing({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color =
    pct >= 90
      ? "bg-[#DDEBDD] text-[#234B30] ring-[#B8D6B8]"
      : pct >= 70
        ? "bg-[#FFE1CF] text-[#8E3C15] ring-[#F4B995]"
        : "bg-rose-50 text-rose-700 ring-rose-200";
  return (
    <div
      className={`flex h-12 w-12 flex-col items-center justify-center rounded-full text-xs font-extrabold shadow-md ring-2 ${color}`}
    >
      <span>{pct}%</span>
    </div>
  );
}

export function RecipeCard({ recipe }: { recipe: RankedRecipe }) {
  const match = recipe.match;
  const categoryVariant =
    match.category === "ready"
      ? "success"
      : match.category === "almost"
        ? "warning"
        : "danger";

  const imageSrc = { id: recipe.id, name: recipe.name, cuisine: recipe.cuisine, region: recipe.region ?? null, image: recipe.image, isAiGenerated: recipe.isAiGenerated };

  return (
    <Link href={`/recipes/${recipe.id}`} className="block h-full">
      <Card className="group flex h-full flex-col overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-[#F47B43]/45 hover:shadow-[0_18px_42px_rgba(244,123,67,0.13)]">
        <div className="relative h-44 w-full overflow-hidden bg-[#FFE1CF]/35">
          <RecipeImage
            recipe={imageSrc}
            alt={recipe.name}
            status={recipe.imageStatus}
            recipeId={recipe.id}
            compact
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#30231D]/55 via-transparent to-transparent" />

          <div className="absolute top-3 right-3">
            <MatchRing value={match.ingredientCoverage} />
          </div>

          {recipe.isAiGenerated && (
            <Badge variant="purple" className="absolute top-3 left-3 bg-[#FFFCF7]/95">
              <Sparkles className="mr-1 h-3 w-3 text-[#F06424]" /> AI Generated
            </Badge>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between space-y-3 p-5">
          <div className="space-y-3">
            <div>
              <h3 className="text-base font-bold text-[#30231D] transition-colors group-hover:text-[#F06424]">
                {recipe.name}
              </h3>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#76675D]">
                {recipe.description}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <Badge variant={categoryVariant}>
                {match.category === "ready"
                  ? "Ready to cook"
                  : match.category === "almost"
                    ? "Almost ready"
                    : "Needs shopping"}
              </Badge>
              <Badge>{titleCase(recipe.cuisine)}</Badge>
              <Badge variant="info">{titleCase(recipe.difficulty)}</Badge>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#76675D]">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-[#F06424]" /> {recipe.totalTime} min
              </span>
              <span className="inline-flex items-center gap-1">
                <Gauge className="h-3.5 w-3.5 text-[#F06424]" /> Score {Math.round(match.score)}
              </span>
              {recipe.nutrition?.calories != null && (
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3.5 w-3.5 text-[#F06424]" /> ~{recipe.nutrition.calories} kcal
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[#F3E8DC] pt-3">
            <div className="flex flex-wrap gap-1">
              {match.availableIngredients.slice(0, 4).map((i) => (
                <span
                  key={i.canonicalName}
                  className="rounded-xl bg-[#DDEBDD]/75 px-2 py-0.5 text-[10px] font-semibold text-[#234B30]"
                >
                  ✓ {titleCase(i.name)}
                </span>
              ))}
              {match.partialIngredients.slice(0, 2).map((i) => (
                <span
                  key={i.canonicalName}
                  className="rounded-xl bg-[#FFE1CF] px-2 py-0.5 text-[10px] font-semibold text-[#8E3C15]"
                >
                  ⚠ {titleCase(i.name)}
                </span>
              ))}
              {match.missingIngredients.slice(0, 3).map((i) => (
                <span
                  key={i.canonicalName}
                  className="rounded-xl bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700"
                >
                  ✕ {titleCase(i.name)}
                </span>
              ))}
            </div>
            <p className="text-[11px] font-medium text-[#76675D]">
              {match.missingIngredients.length === 0
                ? "No shopping required"
                : `Requires ${match.missingIngredients.length} additional ingredient${match.missingIngredients.length > 1 ? "s" : ""}`}
              {" · "}
              Match {formatPercent(match.ingredientCoverage)}
            </p>
          </div>
        </div>
      </Card>
    </Link>
  );
}

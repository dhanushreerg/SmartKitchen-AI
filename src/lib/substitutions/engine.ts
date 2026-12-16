import { canonicalizeIngredientName } from "@/lib/ingredients/normalize";
import { SUBSTITUTION_RULES } from "@/lib/substitutions/knowledge";
import type { SubstitutionSuggestion } from "@/types";

export interface SubstitutionQuery {
  missingIngredient: string;
  recipeName?: string;
  recipeCuisine?: string;
  recipeDescription?: string;
  mealType?: string;
  requiredQuantity?: number;
  requiredUnit?: string;
  pantryCanonicalNames?: string[];
}

function contextScore(ruleContexts: string[] | undefined, haystack: string): number {
  if (!ruleContexts || ruleContexts.length === 0) return 0.15;
  let hits = 0;
  for (const ctx of ruleContexts) {
    if (haystack.includes(ctx.toLowerCase())) hits += 1;
  }
  if (hits === 0) return 0;
  return Math.min(0.35, hits * 0.12);
}

export function findSubstitutions(query: SubstitutionQuery): SubstitutionSuggestion[] {
  const missing = canonicalizeIngredientName(query.missingIngredient);
  const haystack = [
    query.recipeName,
    query.recipeCuisine,
    query.recipeDescription,
    query.mealType,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const pantry = new Set((query.pantryCanonicalNames ?? []).map((p) => p.toLowerCase()));
  const qty = query.requiredQuantity ?? 1;
  const unit = query.requiredUnit ?? "count";

  const matches = SUBSTITUTION_RULES.filter(
    (r) => canonicalizeIngredientName(r.ingredient) === missing,
  ).map((rule) => {
    const subCanonical = canonicalizeIngredientName(rule.substitute);
    const ctxBonus = contextScore(rule.contexts, haystack);
    const pantryBonus = pantry.has(subCanonical) ? 0.12 : 0;
    const confidence = Math.min(0.99, rule.confidence + ctxBonus + pantryBonus);

    return {
      substitute: rule.substitute,
      canonicalName: subCanonical,
      ratio: rule.ratio,
      quantity: Math.round(qty * rule.ratio * 100) / 100,
      unit,
      effect: rule.effect,
      confidence: Math.round(confidence * 100) / 100,
      context: rule.contexts?.[0] ?? null,
      notes: rule.notes ?? null,
      inPantry: pantry.has(subCanonical),
    };
  });

  return matches
    .sort((a, b) => {
      if (a.inPantry !== b.inPantry) return a.inPantry ? -1 : 1;
      return b.confidence - a.confidence;
    })
    .map(({ inPantry: _inPantry, ...rest }) => rest);
}

export function answerSubstitutionQuestion(
  question: string,
  query: SubstitutionQuery,
): { answer: string; suggestions: SubstitutionSuggestion[] } {
  const suggestions = findSubstitutions(query);
  const q = question.toLowerCase();

  if (suggestions.length === 0) {
    return {
      answer: `I don't have a strong contextual substitute for ${query.missingIngredient} in this recipe yet. You can skip it if it's optional, or add it to your shopping list.`,
      suggestions: [],
    };
  }

  const top = suggestions[0];

  if (q.includes("yogurt") || q.includes("instead")) {
    const mentioned = suggestions.find((s) =>
      q.includes(s.canonicalName) || q.includes(s.substitute.toLowerCase()),
    );
    if (mentioned) {
      return {
        answer: `Yes — ${mentioned.substitute} can work here (confidence ${Math.round(mentioned.confidence * 100)}%). Use about ${mentioned.quantity} ${mentioned.unit}. Effect: ${mentioned.effect}`,
        suggestions,
      };
    }
  }

  if (q.includes("taste") || q.includes("change") || q.includes("texture")) {
    return {
      answer: `The best option is ${top.substitute}. ${top.effect}${top.notes ? ` Tip: ${top.notes}` : ""}`,
      suggestions,
    };
  }

  if (q.includes("oven")) {
    return {
      answer:
        "If you don't have an oven, try stovetop or microwave adaptations: use a covered pan on low heat, or a microwave-safe dish in short bursts. Texture may be softer than baked versions.",
      suggestions,
    };
  }

  const pantryFirst = suggestions.filter((s) =>
    (query.pantryCanonicalNames ?? []).includes(s.canonicalName),
  );
  const lead = pantryFirst[0] ?? top;

  return {
    answer: `For ${query.missingIngredient} in ${query.recipeName ?? "this recipe"}, try ${lead.substitute} (${Math.round(lead.confidence * 100)}% match). Use ~${lead.quantity} ${lead.unit}. ${lead.effect}`,
    suggestions,
  };
}

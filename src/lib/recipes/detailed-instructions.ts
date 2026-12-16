import { isAiConfigured } from "@/lib/ai/config";
import { completeJson } from "@/lib/ai/llm";
import { canonicalizeIngredientName } from "@/lib/ingredients/normalize";
import { validateRecipeIntegrity, type ValidationIssue } from "@/lib/recipes/validation";

/**
 * Very specific, beginner-proof cooking instructions.
 *
 * ADDITIVE module: nothing existing was rewritten. It uses the app's existing AI
 * provider (via completeJson) to write a recipe-specific method, checks it with
 * the existing integrity validator, and serialises it into the SAME
 * "Step N — Title: action Heat: … Time: … Look for: … Tip: …" string format the
 * recipe pages already parse. If the provider is not configured, or the model
 * output fails validation twice, it returns null so the caller keeps whatever
 * instructions it already had — nothing is ever invented or half-written.
 */

export interface DetailedInstructionInput {
  name: string;
  existingInstructions?: string[];
  description?: string | null;
  cuisine?: string | null;
  region?: string | null;
  mealType?: string | null;
  difficulty?: string | null;
  preparationTime?: number | null;
  cookingTime?: number | null;
  totalTime?: number | null;
  servings?: number | null;
  equipment?: string[] | null;
  dietaryTags?: string[] | null;
  allergens?: string[] | null;
  ingredients: Array<{
    name: string;
    canonicalName?: string | null;
    quantity: number;
    unit: string;
    optional?: boolean | null;
  }>;
}

export interface DetailedInstructionResult {
  steps: string[];
  attempts: number;
  warnings: string[];
}

interface RawStep {
  title?: unknown;
  actions?: unknown;
  action?: unknown;
  heat?: unknown;
  time?: unknown;
  visualCue?: unknown;
  tip?: unknown;
  commonMistake?: unknown;
}

/** Average characters of narrative per step above which a recipe counts as already detailed. */
const DETAILED_AVG_ACTION_CHARS = 230;
const MIN_STEPS = 5;
const MAX_STEPS = 15;

function text(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** Keep the metadata markers the recipe page parses unambiguous. */
function neutraliseMarkers(value: string): string {
  return value.replace(/\b(heat|time|tip|look for)\s*:/gi, "$1 -");
}

function ensurePeriod(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return /[.!?)]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function cleanSentence(value: string): string {
  return ensurePeriod(neutraliseMarkers(text(value)));
}

/** Split a legacy step string into the narrative part only (drops Heat/Time/Look for/Tip). */
function narrativeOf(step: string): string {
  const body = step.replace(/^Step\s+\d+\s*—\s*/, "");
  const cut = body.search(/\b(Heat|Time|Look for|Tip):/);
  return (cut === -1 ? body : body.slice(0, cut)).trim();
}

/**
 * Has this recipe already been given the detailed method? Heuristic on stored
 * text only (no schema change): enough steps, each with cues, and substantial prose.
 */
export function hasDetailedInstructions(instructions: string[]): boolean {
  if (instructions.length < MIN_STEPS) return false;
  const withCues = instructions.filter((s) => /Heat:/.test(s) && /Time:/.test(s) && /Look for:/.test(s)).length;
  if (withCues < instructions.length - 1) return false;
  const avg = instructions.reduce((sum, s) => sum + narrativeOf(s).length, 0) / instructions.length;
  return avg >= DETAILED_AVG_ACTION_CHARS;
}

function ingredientLine(i: DetailedInstructionInput["ingredients"][number]): string {
  const qty = Math.round(i.quantity * 100) / 100;
  return `- ${qty} ${i.unit} ${i.name}${i.optional ? " (optional)" : ""}`.replace(/\s+/g, " ");
}

function buildSystemPrompt(input: DetailedInstructionInput, feedback: string[]): string {
  const servings = input.servings && input.servings > 0 ? input.servings : 2;
  const lines = [
    `You are a professional recipe developer and cooking teacher writing the METHOD for exactly one dish: "${input.name}".`,
    `The reader is a complete beginner standing at the stove who cannot ask questions. Every step must tell them precisely what to do, with what, how much, how hot, for how long, and how to know it worked.`,
    ``,
    `DISH CONTEXT`,
    input.description ? `Description: ${input.description}` : "",
    input.cuisine || input.region ? `Cuisine/region: ${[input.cuisine, input.region].filter(Boolean).join(" / ")}` : "",
    input.mealType ? `Meal type: ${input.mealType}` : "",
    `Servings: ${servings}`,
    input.preparationTime ? `Preparation time: ${input.preparationTime} min` : "",
    input.cookingTime ? `Cooking time: ${input.cookingTime} min` : "",
    input.equipment?.length ? `Equipment available: ${input.equipment.join(", ")}` : "",
    input.dietaryTags?.length ? `Dietary tags that MUST stay true: ${input.dietaryTags.join(", ")}` : "",
    input.allergens?.length ? `Allergens present (do not add others): ${input.allergens.join(", ")}` : "",
    ``,
    `INGREDIENTS (the ONLY ingredients you may use, besides water and salt):`,
    ...input.ingredients.map(ingredientLine),
    ``,
        "",
    "EXISTING COOKING METHOD — PRESERVE THIS:",
    ...(input.existingInstructions?.length
      ? input.existingInstructions.map((step, index) => `${index + 1}. ${step}`)
      : ["No existing instructions were provided."]),
    "",
    "REFINEMENT REQUIREMENTS:",
    "1. Your task is to IMPROVE the existing instructions, not invent a different recipe.",
    "2. Preserve the same cooking method, techniques, sequence of operations, and intended result.",
    "3. Do not replace frying with baking, boiling with steaming, or change any other cooking technique.",
    "4. Do not add, remove, or substitute ingredients. Preserve every listed ingredient and its exact quantity and unit.",
    "5. Improve clarity, beginner-friendly explanations, precise timings, heat levels, visual cues, and practical tips.",
    "6. You may divide an existing stage into clearer steps, or combine redundant steps, but do not change the actual cooking process.",
    "7. If the existing instructions contain a necessary cooking stage, it must remain in the refined version.",
    `RULES`,
    `1. Write a method that is specific to THIS dish. Use the real technique for it (for example biryani = par-boil rice, build masala, layer, dum; dosa = batter, hot tawa, spread, crisp; curry = tadka, masala, gravy, add main item). Never reuse a generic template.`,
    `2. Never mention an ingredient that is not in the list above (water and salt are always allowed). Never introduce meat, fish, egg, dairy or any other main ingredient that is not listed. Every non-optional ingredient must be used, and each must be named in the step where it goes in, together with its exact quantity and unit from the list.`,
    `3. First step is always preparation: say exactly what to wash, peel, soak, boil, marinate or measure, and how to cut each item (for example "cut into 1 cm cubes", "slice into thin half-moons"). Say which pan/pot to use and its size (for example "a 24 cm non-stick kadai").`,
    `4. Every step has: a short title; 3 to 7 "actions", each one a single precise imperative sentence with the exact amount, the vessel or tool, and a duration where time matters; a heat level (for example "medium flame", "low flame", "high flame, then reduce to low", or "no heat" for prep); the time for the step; one visual/smell/sound/texture cue that tells the cook the step is done (colour, bubbling, crackling, oil separating from the masala, edges lifting, raw smell gone, etc.); one practical tip including what to do if it goes wrong (too dry, too thick, sticking, burning).`,
    `5. Use concrete numbers, never vague words. Forbidden: "cook well", "add spices", "prepare the mixture", "until done", "as needed" without a number, "some", "a bit". If a spice quantity is listed, use that quantity; do not invent unlisted spices.`,
    `6. Step count: 5-6 for very simple dishes, 7-9 for regular home cooking, 9-12 for complex dishes, up to 15 only for advanced regional dishes. Each step must be one meaningful stage of cooking; do not pad.`,
    `7. Timings must add up to roughly the stated preparation + cooking time (soaking/fermenting/resting excepted, and say so).`,
    `8. The final step covers plating, garnish, what to serve it with, how long it keeps in the fridge, and how to reheat it.`,
    `9. Quantities in the ingredient list are for ${servings} serving(s); write amounts exactly as listed.`,
    ``,
    `OUTPUT: respond ONLY with JSON: {"steps":[{"title":string,"actions":[string,...],"heat":string,"time":string,"visualCue":string,"tip":string}]}`,
  ].filter((line) => line !== "");

  if (feedback.length > 0) {
    lines.push(
      ``,
      `YOUR PREVIOUS ATTEMPT WAS REJECTED. Fix every one of these problems and return a corrected full method:`,
      ...feedback.map((f) => `- ${f}`),
    );
  }
  return lines.join("\n");
}

interface ParsedSteps {
  steps: Array<{ title: string; actions: string[]; heat: string; time: string; visualCue: string; tip: string }>;
}

function parseModelOutput(content: string): ParsedSteps | { error: string } {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return { error: "The response was not valid JSON." };
  }
  const rawSteps = (json as { steps?: unknown })?.steps;
  if (!Array.isArray(rawSteps)) return { error: 'The JSON must contain a "steps" array.' };

  const steps: ParsedSteps["steps"] = [];
  for (const raw of rawSteps as RawStep[]) {
    const title = text(raw.title).replace(/:/g, " -");
    const actionsRaw = Array.isArray(raw.actions)
      ? (raw.actions as unknown[]).map(text).filter(Boolean)
      : text(raw.action)
        ? [text(raw.action)]
        : [];
    if (!title || actionsRaw.length === 0) continue;
    steps.push({
      title,
      actions: actionsRaw.map(cleanSentence),
      heat: text(raw.heat) || "no heat",
      time: text(raw.time) || "1-2 minutes",
      visualCue: text(raw.visualCue),
      tip: [text(raw.tip), text(raw.commonMistake)].filter(Boolean).join(" "),
    });
  }
  return { steps };
}

/** One step → the existing "Step N — Title: action Heat: … Time: … Look for: … Tip: …" format. */
export function formatDetailedStep(
  index: number,
  step: { title: string; actions: string[]; heat: string; time: string; visualCue: string; tip: string },
): string {
  const parts = [`${step.title}: ${step.actions.join("\n")}`];
  if (step.heat) parts.push(`Heat: ${ensurePeriod(neutraliseMarkers(step.heat)).replace(/\.$/, "")}.`);
  if (step.time) parts.push(`Time: ${ensurePeriod(neutraliseMarkers(step.time)).replace(/\.$/, "")}.`);
  if (step.visualCue) parts.push(`Look for: ${ensurePeriod(neutraliseMarkers(step.visualCue)).replace(/\.$/, "")}.`);
  if (step.tip) parts.push(`Tip: ${ensurePeriod(neutraliseMarkers(step.tip))}`);
  return `Step ${index + 1} — ${parts.join(" ")}`;
}

function toValidatable(input: DetailedInstructionInput, instructions: string[]) {
  return {
    name: input.name,
    description: input.description ?? undefined,
    cuisine: input.cuisine ?? undefined,
    region: input.region ?? undefined,
    mealType: input.mealType ?? undefined,
    totalTime: input.totalTime ?? (input.preparationTime ?? 10) + (input.cookingTime ?? 20),
    servings: input.servings ?? 2,
    dietaryTags: input.dietaryTags ?? [],
    allergens: input.allergens ?? [],
    equipment: input.equipment ?? [],
    ingredients: input.ingredients.map((i) => ({
      name: i.name,
      canonicalName: i.canonicalName || canonicalizeIngredientName(i.name) || i.name.toLowerCase(),
      quantity: i.quantity,
      unit: i.unit,
      optional: Boolean(i.optional),
    })),
    instructions,
  };
}

/** Quality gate on top of the existing integrity validator. Returns the reasons it failed. */
export function checkDetailedSteps(
  input: DetailedInstructionInput,
  parsed: ParsedSteps["steps"],
  formatted: string[],
): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];

  if (parsed.length < MIN_STEPS) problems.push(`Only ${parsed.length} steps; write at least ${MIN_STEPS} meaningful steps.`);
  if (parsed.length > MAX_STEPS) problems.push(`${parsed.length} steps is too many; use at most ${MAX_STEPS}.`);

  const shallow = parsed
  .map((s, i) => ({
    i,
    len: s.actions.join(" ").length,
    n: s.actions.length,
  }))
  .filter((s) => s.len < 120 || s.n < 3 || s.n > 7);

for (const s of shallow) {
  problems.push(
    `Step ${s.i + 1} must contain 3-7 precise actions and at least 120 characters of useful instructions.`
  );
}
  for (const [i, s] of parsed.entries()) {
    if (!s.visualCue) problems.push(`Step ${i + 1} has no visual/smell/texture cue.`);
    if (!/\d/.test(s.time)) problems.push(`Step ${i + 1} has no numeric time.`);
  }

  // Quantities must actually appear for the main (non-optional) ingredients.
  const body = formatted.join(" ").toLowerCase();
  for (const ing of input.ingredients) {
    if (ing.optional) continue;
    const q = Math.round(ing.quantity * 100) / 100;
    const hasQty = new RegExp(`(^|[^\\d.])${String(q).replace(".", "\\.")}(\\s|-)?`).test(body);
    if (!hasQty && q > 0 && formatted.length > 0) {
      warnings.push(`Quantity ${q} ${ing.unit} for "${ing.name}" is not stated in any step.`);
    }
  }
  if (warnings.length > Math.ceil(input.ingredients.length / 2)) {
    problems.push("Most ingredient quantities are missing from the steps; state each listed quantity where the ingredient is added.");
  }

  const validation = validateRecipeIntegrity(toValidatable(input, formatted));
  for (const issue of validation.issues as ValidationIssue[]) {
    if (issue.severity === "error") problems.push(issue.message);
  }
  return { problems, warnings };
}

/**
 * Generate very specific instructions with the existing AI provider.
 * Returns null (never partial output) when unconfigured or when two validated
 * attempts both fail; the caller then keeps the existing instructions.
 */
export async function generateDetailedInstructions(
  input: DetailedInstructionInput,
  options?: { maxAttempts?: number; complete?: typeof completeJson; aiReady?: boolean },
): Promise<DetailedInstructionResult | null> {
  const ready = options?.aiReady ?? isAiConfigured();
  if (!ready || input.ingredients.length === 0) return null;

  const complete = options?.complete ?? completeJson;
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 2);
  let feedback: string[] = [];

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const content = await complete(
      buildSystemPrompt(input, feedback),
      JSON.stringify({ dish: input.name, servings: input.servings ?? 2 }),
      { temperature: 0.3 },
    );
    if (!content) {
      feedback = ["The provider returned no content."];
      continue;
    }
    const parsed = parseModelOutput(content);
    if ("error" in parsed) {
      feedback = [parsed.error];
      continue;
    }
    const formatted = parsed.steps.map((s, i) => formatDetailedStep(i, s));
    const { problems, warnings } = checkDetailedSteps(input, parsed.steps, formatted);
    if (problems.length === 0) {
      return { steps: formatted, attempts: attempt, warnings };
    }
    console.warn(
      `Detailed instructions for "${input.name}" rejected on attempt ${attempt}: ${problems.slice(0, 4).join(" | ")}`,
    );
    feedback = problems.slice(0, 8);
  }
  return null;
}

/**
 * Upgrade the instructions of a freshly generated recipe (pantry generation,
 * natural-language search) before it is shown or saved. Only the `instructions`
 * field changes, and only when the detailed method passes validation; otherwise
 * the recipe is returned untouched.
 */
export async function withDetailedInstructions<
  T extends {
    name: string;
    description?: string | null;
    cuisine?: string | null;
    region?: string | null;
    mealType?: string | null;
    difficulty?: string | null;
    preparationTime?: number | null;
    cookingTime?: number | null;
    totalTime?: number | null;
    servings?: number | null;
    equipment?: string[] | null;
    dietaryTags?: string[] | null;
    ingredients: Array<{ name: string; canonicalName?: string | null; quantity: number; unit: string; optional?: boolean | null }>;
    instructions: string[];
  },
>(recipe: T): Promise<T> {
  try {
    const result = await generateDetailedInstructions({
      ...recipe,
      dietaryTags: (recipe.dietaryTags ?? []).filter((t) => t !== "ai-generated"),
    });
    return result ? { ...recipe, instructions: result.steps } : recipe;
  } catch (error) {
    console.error("Detailed instruction upgrade failed:", error instanceof Error ? error.message : error);
    return recipe;
  }
}

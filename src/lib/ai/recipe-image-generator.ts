import { getAiApiKey, getAiBaseUrl, isAiConfigured } from "@/lib/ai/config";

/**
 * Server-only AI recipe image generation.
 *
 * Reuses the application's existing OpenAI-compatible provider configuration
 * (getAiApiKey / getAiBaseUrl) — no new provider or SDK is introduced.
 * Never import this module from a client component: it reads the API key from
 * server-only environment variables and the key is never logged or returned.
 */

export const RECIPE_IMAGE_SIZE = "1024x1024" as const;
export const DEFAULT_RECIPE_IMAGE_MODEL = "gpt-image-2.5-flare";
export const IMAGE_TIMEOUT_MS = 120_000;
export const IMAGE_MAX_ATTEMPTS = 3;
const BACKOFF_BASE_MS = 2_000;
const BACKOFF_CAP_MS = 30_000;

export function recipeImageModel(): string {
  return process.env.RECIPE_IMAGE_MODEL?.trim() || DEFAULT_RECIPE_IMAGE_MODEL;
}

export function isImageGenerationConfigured(): boolean {
  return isAiConfigured();
}

export class RecipeImageError extends Error {
  readonly retryable: boolean;
  readonly code?: string;

  constructor(message: string, options?: { retryable?: boolean; code?: string }) {
    super(message);
    this.name = "RecipeImageError";
    this.retryable = options?.retryable ?? false;
    this.code = options?.code;
  }
}

export interface RecipeImagePromptInput {
  name: string;
  description?: string | null;
  cuisine?: string | null;
  region?: string | null;
  mealType?: string | null;
  ingredients: Array<{ name: string; quantity?: number; unit?: string }>;
  dietaryTags?: string[];
  /** First instruction steps — they carry the real cooking method. */
  preparation?: string[];
}

export interface GeneratedImageBytes {
  data: Buffer;
  model: string;
  attempts: number;
}

const MEAT_WORDS = ["chicken", "beef", "pork", "bacon", "mutton", "lamb", "turkey", "sausage", "ham", "meat", "fish", "salmon", "tuna", "shrimp", "prawn", "seafood"];
const EGG_WORDS = ["egg", "eggs"];
const DAIRY_WORDS = ["milk", "cheese", "butter", "cream", "yogurt", "paneer", "ghee", "curd", "feta", "mozzarella"];

function mentions(haystack: string, words: string[]): boolean {
  return words.some((word) => new RegExp(`\\b${word}s?\\b`, "i").test(haystack));
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Infer the cooking method from the instructions so the photo matches the real dish. */
function inferCookingMethod(preparation: string[] = []): string | null {
  const text = preparation.join(" ").toLowerCase();
  if (/deep[- ]fry|fry until golden|crispy/.test(text)) return "deep-fried until golden and crisp";
  if (/\bsteam|steamed\b/.test(text)) return "steamed";
  if (/\bgrill|char|smoky|tawa\b/.test(text)) return "griddled or grilled with light char";
  if (/\bbake|oven\b/.test(text)) return "oven-baked";
  if (/\bsimmer|gravy|curry|stew\b/.test(text)) return "slow-simmered in a glossy gravy";
  if (/\bsauté|stir[- ]fry|toss\b/.test(text)) return "wok-tossed or sautéed";
  if (/\bscramble|bhurji\b/.test(text)) return "soft-scrambled";
  if (/\bblend|batter|dosa|crepe|pancake|chilla|rotti\b/.test(text)) return "spread thin and cooked on a hot griddle";
  return null;
}

/**
 * Build a recipe-specific photography prompt from the actual dish identity,
 * its ingredients, and its preparation method — never from the cuisine alone.
 * Pure function: unit-tested without any network access.
 */
export function buildRecipeImagePrompt(input: RecipeImagePromptInput): string {
  const name = input.name.trim();
  if (!name) {
    throw new RecipeImageError("Recipe name is required to generate an image", { retryable: false });
  }

  const ingredientNames = input.ingredients
    .map((i) => i.name.trim())
    .filter(Boolean)
    .slice(0, 12);
  const diet = (input.dietaryTags ?? []).map((t) => t.toLowerCase());
  const haystack = `${name} ${input.description ?? ""} ${ingredientNames.join(" ")}`;

  const isVegan = diet.includes("vegan");
  const isVegetarian = isVegan || diet.includes("vegetarian") || diet.includes("eggetarian");
  const hasMeat = mentions(haystack, MEAT_WORDS);
  const hasEgg = mentions(haystack, EGG_WORDS);
  const hasDairy = mentions(haystack, DAIRY_WORDS);

  const prohibitions: string[] = [];
  if (isVegan) {
    prohibitions.push("absolutely no meat, fish, eggs, dairy, cheese, butter, cream, or honey (strictly vegan dish)");
  } else if (isVegetarian && !hasMeat) {
    prohibitions.push("no meat, fish, or seafood of any kind");
  }
  if (!hasEgg) prohibitions.push("no eggs unless the recipe contains them");
  if (!hasDairy) prohibitions.push("no cheese, cream, or dairy garnish unless the recipe contains dairy");
  if (!hasMeat) prohibitions.push("no meat or seafood garnish");

  const method = inferCookingMethod(input.preparation);
  const origin = input.region || input.cuisine;
  const isIndian = (input.cuisine || input.region || "").toLowerCase().includes("india") ||
    (input.region || "").toLowerCase().includes("indian") ||
    (input.cuisine || "").toLowerCase() === "indian" ||
    ["karnataka", "andhra", "telangana", "tamil", "kerala", "punjabi", "maharashtrian", "gujarati", "bengali", "rajasthani", "south_indian", "north_indian"].includes(
      (input.region || "").toLowerCase(),
    );

  const parts: string[] = [
    `Photorealistic professional food photography of a freshly prepared dish: "${name}". This is the exact dish — do not generate a generic curry, salad, or unrelated food.`,
  ];

  if (input.description?.trim()) {
    parts.push(`Dish: ${input.description.trim().slice(0, 320)}`);
  }
  if (ingredientNames.length > 0) {
    parts.push(`Visible ingredients must include: ${ingredientNames.join(", ")}.`);
  }
  if (method) {
    parts.push(`Preparation method: ${method}.`);
  }
  if (origin) {
    parts.push(`${capitalize(origin)} home-cooking presentation and plating style.`);
  }
  if (input.mealType && input.mealType !== "any") {
    parts.push(`Served as ${input.mealType}.`);
  }

  parts.push(
    "Natural food photography with realistic food textures and appetizing presentation. Soft natural daylight, realistic shadows and depth, clean elegant food-photography background. Close-up three-quarter composition, high-resolution appearance, professional editorial quality.",
  );

  if (isIndian) {
    parts.push("Plated in an appropriate Indian serving vessel (steel/thali/curry bowl/kadai) with warm natural lighting and traditional home-cooking presentation.");
  }

  parts.push(
    "STRICT ACCURACY: show exactly this finished dish and nothing else. Do not substitute a different dish, do not invent ingredients that change the dish, and " +
      (prohibitions.length > 0 ? prohibitions.join("; ") + ". " : "") +
      "Do not generate generic salads, random curries, or unrelated food. Do not generate text, labels, watermarks, logos, or UI elements. No illustrations or cartoon food. No people, hands, collages, or multiple dishes in the frame. The image must contain one primary finished dish.",
  );

  return parts.join(" ");
}

/** Strip anything that could leak credentials from provider error text. */
function sanitizeProviderMessage(message: string): string {
  return message
    .replace(/sk-[A-Za-z0-9_-]{4,}/g, "sk-[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._~-]+/gi, "Bearer [redacted]")
    .slice(0, 400);
}

function classifyError(error: unknown): { message: string; retryable: boolean; code?: string } {
  const status =
    typeof error === "object" && error !== null && "status" in error
      ? (error as { status?: unknown }).status
      : undefined;
  const rawMessage = error instanceof Error ? error.message : String(error);

  if (status === 401 || status === 403) {
    return { message: "The image provider rejected the API key (check OPENAI_API_KEY)", retryable: false, code: String(status) };
  }
  if (status === 400 || status === 404) {
    return {
      message: `Image request rejected by provider (${status}): ${sanitizeProviderMessage(rawMessage)}. Check RECIPE_IMAGE_MODEL is available on your account.`,
      retryable: false,
      code: String(status),
    };
  }
  if (status === 429) return { message: "Image provider rate limit reached", retryable: true, code: "429" };
  if (typeof status === "number" && status >= 500) {
    return { message: `Image provider server error (${status})`, retryable: true, code: String(status) };
  }
  if (/timeout|timed out|aborted|ETIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN|fetch failed/i.test(rawMessage)) {
    return { message: `Image request timed out after ${Math.round(IMAGE_TIMEOUT_MS / 1000)}s`, retryable: true, code: "timeout" };
  }
  return { message: sanitizeProviderMessage(rawMessage), retryable: true };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GenerateImageOptions {
  model?: string;
  timeoutMs?: number;
  maxAttempts?: number;
  /** Base delay for exponential backoff between retries (ms). */
  backoffBaseMs?: number;
  signal?: AbortSignal;
  /** Injectable transport for tests — defaults to the configured provider. */
  fetchImpl?: typeof fetch;
}

/**
 * Call the image provider and return validated image bytes.
 * Retries retryable failures with exponential backoff, bounded by maxAttempts.
 * Authentication, model-availability, and validation failures fail fast.
 */
export async function generateRecipeImageBytes(
  input: RecipeImagePromptInput,
  options?: GenerateImageOptions,
): Promise<GeneratedImageBytes> {
  const apiKey = getAiApiKey();
  if (!apiKey) {
    throw new RecipeImageError(
      "Image generation is not configured: set OPENAI_API_KEY (or AI_API_KEY) on the server. The recipe is saved and can be retried once a key is present.",
      { retryable: false, code: "not_configured" },
    );
  }

  const model = options?.model ?? recipeImageModel();
  const timeoutMs = options?.timeoutMs ?? IMAGE_TIMEOUT_MS;
  const maxAttempts = Math.max(1, options?.maxAttempts ?? IMAGE_MAX_ATTEMPTS);
  const backoffBaseMs = options?.backoffBaseMs ?? BACKOFF_BASE_MS;
  const prompt = buildRecipeImagePrompt(input);
  const doFetch = options?.fetchImpl ?? fetch;

  let attempt = 0;
  for (;;) {
    attempt += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    // Honour an external cancellation signal too.
    const onExternalAbort = () => controller.abort();
    options?.signal?.addEventListener("abort", onExternalAbort);

    try {
      const response = await doFetch(`${getAiBaseUrl().replace(/\/$/, "")}/images/generations`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          prompt,
          n: 1,
          size: RECIPE_IMAGE_SIZE,
          output_format: "webp",
          quality: "high",
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        const failure = classifyError(
          Object.assign(new Error(detail || `HTTP ${response.status}`), { status: response.status }),
        );
        throw new RecipeImageError(failure.message, { retryable: failure.retryable, code: failure.code });
      }

      const payload = (await response.json()) as {
        data?: Array<{ b64_json?: string; url?: string }>;
      };
      const b64 = payload.data?.[0]?.b64_json;
      if (!b64) {
        throw new RecipeImageError("Image provider returned no image data", { retryable: true, code: "empty_response" });
      }

      const data = Buffer.from(b64, "base64");
      if (data.length < 1024) {
        throw new RecipeImageError("Image provider returned an empty or truncated image", {
          retryable: true,
          code: "invalid_bytes",
        });
      }

      return { data, model, attempts: attempt };
    } catch (error) {
      const classified =
        error instanceof RecipeImageError
          ? { message: error.message, retryable: error.retryable, code: error.code }
          : classifyError(error);

      const lastAttempt = attempt >= maxAttempts;
      if (!classified.retryable || lastAttempt) {
        throw new RecipeImageError(
          lastAttempt && classified.retryable
            ? `${classified.message} (after ${attempt} attempt${attempt === 1 ? "" : "s"})`
            : classified.message,
          { retryable: false, code: classified.code },
        );
      }
      await sleep(Math.min(backoffBaseMs * 2 ** (attempt - 1), BACKOFF_CAP_MS));
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onExternalAbort);
    }
  }
}

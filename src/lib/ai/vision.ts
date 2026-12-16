
import {
  canonicalizeIngredientName,
  getDefaultUnit,
  getIngredientCategory,
} from "@/lib/ingredients/normalize";
import type { DetectedIngredientResult } from "@/types";

export class VisionUnavailableError extends Error {
  constructor(message = "Local vision service is unavailable. Make sure Ollama is running and qwen2.5vl:3b is installed.") {
    super(message);
    this.name = "VisionUnavailableError";
  }
}

export class NoIngredientsDetectedError extends Error {
  constructor() {
    super("No food ingredients could be identified confidently in this image. Try a clearer photo or add ingredients manually.");
    this.name = "NoIngredientsDetectedError";
  }
}

interface VisionCandidate {
  name: string;
  confidence: number;
  estimated_quantity?: number;
  unit?: string;
}

export class IngredientDetectionService {
  async detectIngredients(
    imageBase64: string,
    mimeType = "image/jpeg",
  ): Promise<{
    detections: DetectedIngredientResult[];
    provider: "ollama-local";
    model: string;
  }> {
    const baseUrl = (
      process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434"
    ).replace(/\/+$/, "");

    const model =
      process.env.OLLAMA_VISION_MODEL || "qwen2.5vl:3b";

    const base64 = imageBase64.startsWith("data:")
      ? imageBase64.substring(imageBase64.indexOf(",") + 1)
      : imageBase64;

    if (!base64) {
      throw new Error("No image data was received.");
    }

    let response: Response;

    try {
      response = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(180000),
        body: JSON.stringify({
          model,
          stream: false,
          format: "json",
          messages: [
            {
              role: "user",
              content: `
You are an accurate refrigerator ingredient recognition system.

Inspect this actual refrigerator image carefully.
Identify only food ingredients visibly present.
Do not invent ingredients.
Do not identify containers or packaging as food.
Estimate quantities conservatively.

Return ONLY valid JSON in this exact format:
{
  "ingredients": [
    {
      "name": "tomato",
      "confidence": 0.95,
      "estimated_quantity": 3,
      "unit": "count"
    }
  ]
}

If no ingredients are visible, return:
{"ingredients":[]}

Use confidence values between 0 and 1.
Use simple common ingredient names.
              `.trim(),
              images: [base64],
            },
          ],
        }),
      });
    } catch (error) {
      throw new VisionUnavailableError(
        `Cannot connect to Ollama at ${baseUrl}. Check that Ollama is running. Details: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        `Ollama vision request failed (${response.status}): ${detail.slice(0, 500)}`,
      );
    }

    const data = await response.json() as {
      message?: { content?: string };
      error?: string;
    };

    if (data.error) {
      throw new Error(`Ollama error: ${data.error}`);
    }

    const content = data.message?.content;

    if (!content) {
      throw new Error("Ollama returned an empty vision response.");
    }

    let parsed: { ingredients?: unknown };

    try {
      const cleaned = content
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();

      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error(
        `Ollama returned invalid JSON. Response: ${content.slice(0, 300)}`,
      );
    }

    if (!Array.isArray(parsed.ingredients)) {
      throw new Error("Ollama response did not contain an ingredients array.");
    }

    const candidates: VisionCandidate[] = parsed.ingredients.flatMap(
      (raw): VisionCandidate[] => {
        if (!raw || typeof raw !== "object") return [];

        const item = raw as Record<string, unknown>;

        const name =
          typeof item.name === "string"
            ? item.name
            : typeof item.ingredient === "string"
              ? item.ingredient
              : "";

        if (!name.trim()) return [];

        const confidence =
          typeof item.confidence === "number"
            ? item.confidence
            : 0.75;

        return [{
          name: name.trim(),
          confidence,
          estimated_quantity:
            typeof item.estimated_quantity === "number"
              ? item.estimated_quantity
              : typeof item.quantity === "number"
                ? item.quantity
                : 1,
          unit:
            typeof item.unit === "string"
              ? item.unit
              : undefined,
        }];
      },
    );

    const detections = this.normalizeDetectedIngredients(candidates);

    return {
      detections,
      provider: "ollama-local",
      model,
    };
  }

  normalizeDetectedIngredients(
    results: VisionCandidate[],
  ): DetectedIngredientResult[] {
    const seen = new Set<string>();

    return results
      .map((item) => {
        const canonicalName = canonicalizeIngredientName(item.name);
        const confidence = clampConfidence(item.confidence);
        const estimatedQuantity = Number(
          item.estimated_quantity ?? 1,
        );

        return {
          name: canonicalName || item.name.trim(),
          canonicalName,
          confidence,
          estimatedQuantity:
            Number.isFinite(estimatedQuantity) && estimatedQuantity > 0
              ? Math.min(estimatedQuantity, 100)
              : 1,
          unit: item.unit?.trim() || getDefaultUnit(canonicalName),
          needsConfirmation: confidence < 0.85,
          category: getIngredientCategory(canonicalName),
        } as DetectedIngredientResult & { category?: string };
      })
      .filter((item) => {
        if (!item.canonicalName || seen.has(item.canonicalName)) {
          return false;
        }

        seen.add(item.canonicalName);
        return true;
      })
      .sort((a, b) => b.confidence - a.confidence);
  }
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0;

  return Math.min(0.99, Math.max(0.01, value));
}

export const ingredientDetectionService =
  new IngredientDetectionService();

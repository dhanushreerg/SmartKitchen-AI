import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IngredientDetectionService,
  VisionUnavailableError,
} from "@/lib/ai/vision";

describe("IngredientDetectionService", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("fails clearly when no vision API key is configured", async () => {
    vi.stubEnv("AI_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("VISION_API_KEY", "");

    await expect(
      new IngredientDetectionService().detectIngredients("data:image/jpeg;base64,Zm9v"),
    ).rejects.toBeInstanceOf(VisionUnavailableError);
  });

  it("uses the configured vision model and returns only model detections", async () => {
    vi.stubEnv("VISION_API_KEY", "test-key");
    vi.stubEnv("AI_BASE_URL", "https://example.test/v1");
    vi.stubEnv("VISION_MODEL", "gpt-5.4-mini");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify({
                ingredients: [
                  { name: "tomato", confidence: 0.96, estimated_quantity: 3, unit: "count" },
                  { name: "spinach", confidence: 0.74, estimated_quantity: 1, unit: "bunch" },
                ],
              }),
            },
          }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await new IngredientDetectionService().detectIngredients(
      "data:image/jpeg;base64,Zm9v",
      "image/jpeg",
    );

    expect(result.provider).toBe("openai-vision");
    expect(result.model).toBe("gpt-5.4-mini");
    expect(result.detections).toHaveLength(2);
    expect(result.detections[0].canonicalName).toBe("tomato");
    expect(result.detections[0].confidence).toBe(0.96);
    expect(result.detections[1].needsConfirmation).toBe(true);
    const request = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(request.model).toBe("gpt-5.4-mini");
    expect(request.messages[1].content[1].image_url.detail).toBe("high");
  });

  it("returns an empty list when the model identifies no ingredients", async () => {
    vi.stubEnv("VISION_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify({ ingredients: [] }) } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    const result = await new IngredientDetectionService().detectIngredients(
      "data:image/jpeg;base64,Zm9v",
    );
    expect(result.detections).toEqual([]);
  });

  it("does not invent ingredients when the provider fails", async () => {
    vi.stubEnv("VISION_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("unavailable", { status: 503 })));

    await expect(
      new IngredientDetectionService().detectIngredients("data:image/jpeg;base64,Zm9v"),
    ).rejects.toThrow(/Vision provider request failed/);
  });
});

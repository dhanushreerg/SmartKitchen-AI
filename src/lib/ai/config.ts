export function getAiApiKey(): string | undefined {
  return (
    process.env.AI_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.VISION_API_KEY ||
    undefined
  );
}

export function getAiBaseUrl(): string {
  return (
    process.env.AI_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    "https://api.openai.com/v1"
  );
}

export function getLlmModel(): string {
  return process.env.AI_MODEL || process.env.OPENAI_MODEL || "gpt-4o-mini";
}

export function getVisionModel(): string {
  return process.env.VISION_MODEL || process.env.AI_VISION_MODEL || "gpt-5.4-mini";
}

export function isAiConfigured(): boolean {
  return Boolean(getAiApiKey());
}

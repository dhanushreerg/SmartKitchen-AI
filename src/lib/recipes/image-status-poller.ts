"use client";

/**
 * Shared, batched poller for recipe image-generation status.
 *
 * Every mounted <RecipeImage> that is waiting on a job registers here; a single
 * timer issues ONE batched request (up to 40 recipe ids) and fans the results
 * out to subscribers. This keeps polling controlled no matter how many cards are
 * on screen, and stops entirely once nothing is pending.
 */

export interface RecipeImageStatus {
  recipeId: number;
  status: "pending" | "processing" | "completed" | "failed";
  imageUrl: string | null;
  resolvedSrc: string;
  isPlaceholder: boolean;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  canRetry: boolean;
}

const POLL_INTERVAL_MS = 4000;
const MAX_POLLS_PER_SESSION = 90; // ~6 minutes of polling per recipe batch

const subscribers = new Map<number, Set<(status: RecipeImageStatus) => void>>();
let timer: ReturnType<typeof setInterval> | null = null;
let pollCount = 0;
let inFlight = false;

function activeIds(): number[] {
  return [...subscribers.keys()].slice(0, 40);
}

async function pollOnce(): Promise<void> {
  if (inFlight) return;
  const ids = activeIds();
  if (ids.length === 0) {
    stopTimer();
    return;
  }
  inFlight = true;
  pollCount += 1;
  try {
    const response = await fetch(`/api/recipes/images/status?recipeIds=${ids.join(",")}`, {
      cache: "no-store",
    });
    if (!response.ok) return;
    const payload = (await response.json()) as { images?: RecipeImageStatus[] };
    for (const image of payload.images ?? []) {
      const callbacks = subscribers.get(image.recipeId);
      if (!callbacks) continue;
      for (const cb of callbacks) cb(image);
      // Terminal states: stop tracking this recipe.
      if (image.status === "completed" || image.status === "failed") {
        subscribers.delete(image.recipeId);
      }
    }
  } catch {
    // Transient network errors are ignored; the next tick retries.
  } finally {
    inFlight = false;
    if (subscribers.size === 0 || pollCount >= MAX_POLLS_PER_SESSION) stopTimer();
  }
}

function startTimer(): void {
  if (timer) return;
  pollCount = 0;
  timer = setInterval(() => void pollOnce(), POLL_INTERVAL_MS);
  // Also poll once shortly after subscribing for a snappy first update.
  setTimeout(() => void pollOnce(), 900);
}

function stopTimer(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** Subscribe to status updates for one recipe. Returns an unsubscribe fn. */
export function subscribeToImageStatus(
  recipeId: number,
  callback: (status: RecipeImageStatus) => void,
): () => void {
  const set = subscribers.get(recipeId) ?? new Set();
  set.add(callback);
  subscribers.set(recipeId, set);
  startTimer();
  return () => {
    const current = subscribers.get(recipeId);
    if (!current) return;
    current.delete(callback);
    if (current.size === 0) subscribers.delete(recipeId);
    if (subscribers.size === 0) stopTimer();
  };
}

export interface RetryResult {
  ok: boolean;
  status?: RecipeImageStatus["status"];
  imageUrl?: string | null;
  error?: string | null;
}

/** Ask the server to (re)generate one recipe's image. Bounded by max attempts. */
export async function retryRecipeImage(recipeId: number): Promise<RetryResult> {
  try {
    const response = await fetch("/api/recipes/images/retry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipeId }),
    });
    const payload = (await response.json()) as {
      ok?: boolean;
      status?: RecipeImageStatus["status"];
      imageUrl?: string | null;
      error?: string | null;
      lastError?: string | null;
    };
    return {
      ok: Boolean(payload.ok),
      status: payload.status,
      imageUrl: payload.imageUrl ?? null,
      error: payload.error ?? payload.lastError ?? null,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Retry failed" };
  }
}

import { db } from "@/db";
import { recipeImageJobs, recipes, type RecipeImageJobStatus } from "@/db/schema";
import { and, asc, eq, isNull, lte, or, sql } from "drizzle-orm";

export type { RecipeImageJobStatus };

export const MAX_IMAGE_ATTEMPTS = 3;

/** Exponential backoff: 1m, 2m, 4m … capped at 30 minutes. */
export function backoffDelayMs(failedAttempts: number): number {
  return Math.min(60_000 * 2 ** Math.max(0, failedAttempts - 1), 30 * 60_000);
}

export interface ImageJobRecord {
  id: number;
  recipeId: number;
  status: RecipeImageJobStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date | null;
  lastError: string | null;
  model: string | null;
  imageUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface JobStats {
  total: number;
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  retryable: number;
}

export interface JobStore {
  ensureJob(recipeId: number, model?: string): Promise<ImageJobRecord>;
  claimDueJobs(limit: number, onlyRecipeIds?: number[]): Promise<ImageJobRecord[]>;
  markCompleted(recipeId: number, imageUrl: string, model: string): Promise<void>;
  markFailed(recipeId: number, error: string, model?: string, terminal?: boolean): Promise<ImageJobRecord>;
  /** Atomically store the image on the recipe and complete the job. */
  completeWithImage(recipeId: number, imageUrl: string, model: string): Promise<void>;
  /** Return crashed mid-flight claims to a retryable failed state. */
  reclaimStale(olderThanMs?: number): Promise<number>;
  resetToPending(recipeId: number): Promise<ImageJobRecord | null>;
  getJob(recipeId: number): Promise<ImageJobRecord | null>;
  listJobs(status?: RecipeImageJobStatus): Promise<ImageJobRecord[]>;
  stats(): Promise<JobStats>;
}

function toRecord(row: typeof recipeImageJobs.$inferSelect): ImageJobRecord {
  return {
    id: row.id,
    recipeId: row.recipeId,
    status: row.status as RecipeImageJobStatus,
    attempts: row.attempts,
    maxAttempts: row.maxAttempts,
    nextAttemptAt: row.nextAttemptAt,
    lastError: row.lastError,
    model: row.model,
    imageUrl: row.imageUrl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** A failed job is retryable while attempts remain and its backoff has elapsed. */
export function isRetryable(job: Pick<ImageJobRecord, "status" | "attempts" | "maxAttempts" | "nextAttemptAt">): boolean {
  if (job.status !== "failed") return false;
  if (job.attempts >= job.maxAttempts) return false;
  return job.nextAttemptAt == null || job.nextAttemptAt.getTime() <= Date.now();
}

/**
 * Every recipe has an identifiable image-generation state:
 * - an explicit job row wins (authoritative),
 * - otherwise a stored real image means previously completed work,
 * - otherwise there is no job producing an image, so the state is "failed".
 *
 * Returning "failed" rather than "pending" is deliberate: with no job row there
 * is nothing that will ever complete it, so the UI shows a retry affordance
 * instead of an endless "Plating your photo…" spinner.
 */
export function deriveImageStatus(storedImage: string | null, job: { status: string } | null): RecipeImageJobStatus {
  if (job) return job.status as RecipeImageJobStatus;
  if (storedImage && !storedImage.includes("placeholder")) return "completed";
  return "failed";
}

export const drizzleJobStore: JobStore = {
  async ensureJob(recipeId: number, model?: string): Promise<ImageJobRecord> {
    const [row] = await db
      .insert(recipeImageJobs)
      .values({ recipeId, model: model ?? null })
      .onConflictDoNothing({ target: recipeImageJobs.recipeId })
      .returning();
    if (row) return toRecord(row);
    const [existing] = await db
      .select()
      .from(recipeImageJobs)
      .where(eq(recipeImageJobs.recipeId, recipeId))
      .limit(1);
    if (!existing) throw new Error(`Image job for recipe ${recipeId} vanished after upsert`);
    return toRecord(existing);
  },

  async claimDueJobs(limit: number, onlyRecipeIds?: number[]): Promise<ImageJobRecord[]> {
    const safeLimit = Math.max(1, Math.min(25, Math.floor(limit) || 1));
    const idFilter =
      onlyRecipeIds && onlyRecipeIds.length > 0
        ? sql`AND recipe_id IN (${sql.join(
            onlyRecipeIds.map((id) => sql`${id}`),
            sql`, `,
          )})`
        : sql``;
    // Atomic claim: concurrent workers can never take the same row thanks to
    // FOR UPDATE SKIP LOCKED inside a single UPDATE … RETURNING statement.
    const claimed = await db.execute<{
      id: number;
      recipe_id: number;
      status: string;
      attempts: number;
      max_attempts: number;
      next_attempt_at: Date | null;
      last_error: string | null;
      model: string | null;
      image_url: string | null;
      created_at: Date;
      updated_at: Date;
    }>(sql`
      UPDATE ${recipeImageJobs}
      SET status = 'processing', attempts = attempts + 1, updated_at = now()
      WHERE id IN (
        SELECT id FROM ${recipeImageJobs}
        WHERE (status = 'pending'
          OR (status = 'failed' AND attempts < max_attempts AND (next_attempt_at IS NULL OR next_attempt_at <= now())))
        ${idFilter}
        ORDER BY updated_at ASC
        LIMIT ${safeLimit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, recipe_id, status, attempts, max_attempts, next_attempt_at, last_error, model, image_url, created_at, updated_at
    `);
    return claimed.rows.map((row) => ({
      id: row.id,
      recipeId: row.recipe_id,
      status: row.status as RecipeImageJobStatus,
      attempts: row.attempts,
      maxAttempts: row.max_attempts,
      nextAttemptAt: row.next_attempt_at,
      lastError: row.last_error,
      model: row.model,
      imageUrl: row.image_url,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  },

  async markCompleted(recipeId: number, imageUrl: string, model: string): Promise<void> {
    await db
      .update(recipeImageJobs)
      .set({ status: "completed", imageUrl, model, lastError: null, nextAttemptAt: null, updatedAt: new Date() })
      .where(eq(recipeImageJobs.recipeId, recipeId));
  },

  async markFailed(recipeId: number, error: string, model?: string, terminal = false): Promise<ImageJobRecord> {
    const [job] = await db
      .select()
      .from(recipeImageJobs)
      .where(eq(recipeImageJobs.recipeId, recipeId))
      .limit(1);
    if (!job) throw new Error(`No image job for recipe ${recipeId}`);
    const isTerminal = terminal || job.attempts >= job.maxAttempts;
    const [updated] = await db
      .update(recipeImageJobs)
      .set({
        status: "failed",
        lastError: error.slice(0, 2000),
        model: model ?? job.model,
        nextAttemptAt: isTerminal ? null : new Date(Date.now() + backoffDelayMs(job.attempts)),
        updatedAt: new Date(),
      })
      .where(eq(recipeImageJobs.recipeId, recipeId))
      .returning();
    return toRecord(updated);
  },

  async completeWithImage(recipeId: number, imageUrl: string, model: string): Promise<void> {
    await db.transaction(async (tx) => {
      await tx.update(recipes).set({ image: imageUrl }).where(eq(recipes.id, recipeId));
      await tx
        .update(recipeImageJobs)
        .set({
          status: "completed",
          imageUrl,
          model,
          lastError: null,
          nextAttemptAt: null,
          updatedAt: new Date(),
        })
        .where(eq(recipeImageJobs.recipeId, recipeId));
    });
  },

  async reclaimStale(olderThanMs = 15 * 60_000): Promise<number> {
    return reclaimStaleJobs(olderThanMs);
  },

  async resetToPending(recipeId: number): Promise<ImageJobRecord | null> {
    const [updated] = await db
      .update(recipeImageJobs)
      .set({ status: "pending", attempts: 0, lastError: null, nextAttemptAt: null, updatedAt: new Date() })
      .where(eq(recipeImageJobs.recipeId, recipeId))
      .returning();
    return updated ? toRecord(updated) : null;
  },

  async getJob(recipeId: number): Promise<ImageJobRecord | null> {
    const [row] = await db
      .select()
      .from(recipeImageJobs)
      .where(eq(recipeImageJobs.recipeId, recipeId))
      .limit(1);
    return row ? toRecord(row) : null;
  },

  async listJobs(status?: RecipeImageJobStatus): Promise<ImageJobRecord[]> {
    const rows = status
      ? await db.select().from(recipeImageJobs).where(eq(recipeImageJobs.status, status)).orderBy(asc(recipeImageJobs.updatedAt))
      : await db.select().from(recipeImageJobs).orderBy(asc(recipeImageJobs.updatedAt));
    return rows.map(toRecord);
  },

  async stats(): Promise<JobStats> {
    const rows = await db
      .select({ status: recipeImageJobs.status, attempts: recipeImageJobs.attempts, maxAttempts: recipeImageJobs.maxAttempts, nextAttemptAt: recipeImageJobs.nextAttemptAt })
      .from(recipeImageJobs);
    const stats: JobStats = { total: rows.length, pending: 0, processing: 0, completed: 0, failed: 0, retryable: 0 };
    for (const row of rows) {
      const status = row.status as RecipeImageJobStatus;
      if (status in stats) stats[status as "pending" | "processing" | "completed" | "failed"] += 1;
      if (isRetryable({ status, attempts: row.attempts, maxAttempts: row.maxAttempts, nextAttemptAt: row.nextAttemptAt })) {
        stats.retryable += 1;
      }
    }
    return stats;
  },
};

/** Stale "processing" rows (worker died mid-flight) become retryable again. */
export async function reclaimStaleJobs(olderThanMs = 15 * 60_000): Promise<number> {
  const cutoff = new Date(Date.now() - olderThanMs);
  const stale = await db
    .update(recipeImageJobs)
    .set({ status: "failed", lastError: "Worker did not finish (reclaimed as retryable)", nextAttemptAt: new Date(), updatedAt: new Date() })
    .where(and(eq(recipeImageJobs.status, "processing"), lte(recipeImageJobs.updatedAt, cutoff)))
    .returning({ id: recipeImageJobs.id });
  void or;
  void isNull;
  return stale.length;
}

/** In-memory store with identical semantics, used by unit tests. */
export function createMemoryJobStore(): JobStore {
  const jobs = new Map<number, ImageJobRecord>();
  let nextId = 1;
  const now = () => new Date();

  return {
    async ensureJob(recipeId: number, model?: string) {
      const existing = jobs.get(recipeId);
      if (existing) return existing;
      const record: ImageJobRecord = {
        id: nextId++,
        recipeId,
        status: "pending",
        attempts: 0,
        maxAttempts: MAX_IMAGE_ATTEMPTS,
        nextAttemptAt: null,
        lastError: null,
        model: model ?? null,
        imageUrl: null,
        createdAt: now(),
        updatedAt: now(),
      };
      jobs.set(recipeId, record);
      return record;
    },
    async claimDueJobs(limit: number, onlyRecipeIds?: number[]) {
      const safe = Math.max(1, Math.min(25, Math.floor(limit) || 1));
      const due = [...jobs.values()]
        .filter((job) => !onlyRecipeIds?.length || onlyRecipeIds.includes(job.recipeId))
        .filter(
          (job) =>
            job.status === "pending" ||
            (job.status === "failed" &&
              job.attempts < job.maxAttempts &&
              (job.nextAttemptAt == null || job.nextAttemptAt.getTime() <= Date.now())),
        )
        .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
        .slice(0, safe);
      for (const job of due) {
        job.status = "processing";
        job.attempts += 1;
        job.updatedAt = now();
      }
      return due.map((job) => ({ ...job }));
    },
    async markCompleted(recipeId: number, imageUrl: string, model: string) {
      const job = jobs.get(recipeId);
      if (!job) throw new Error(`No image job for recipe ${recipeId}`);
      job.status = "completed";
      job.imageUrl = imageUrl;
      job.model = model;
      job.lastError = null;
      job.nextAttemptAt = null;
      job.updatedAt = now();
    },
    async markFailed(recipeId: number, error: string, model?: string, terminal = false) {
      const job = jobs.get(recipeId);
      if (!job) throw new Error(`No image job for recipe ${recipeId}`);
      const isTerminal = terminal || job.attempts >= job.maxAttempts;
      job.status = "failed";
      job.lastError = error.slice(0, 2000);
      if (model) job.model = model;
      job.nextAttemptAt = isTerminal ? null : new Date(Date.now() + backoffDelayMs(job.attempts));
      job.updatedAt = now();
      return { ...job };
    },
    async completeWithImage(recipeId: number, imageUrl: string, model: string) {
      const job = jobs.get(recipeId);
      if (!job) throw new Error(`No image job for recipe ${recipeId}`);
      job.status = "completed";
      job.imageUrl = imageUrl;
      job.model = model;
      job.lastError = null;
      job.nextAttemptAt = null;
      job.updatedAt = now();
    },
    async reclaimStale(olderThanMs = 15 * 60_000) {
      const cutoff = Date.now() - olderThanMs;
      let count = 0;
      for (const job of jobs.values()) {
        // Inclusive comparison, matching the SQL store's `updatedAt <= cutoff`.
        if (job.status === "processing" && job.updatedAt.getTime() <= cutoff) {
          job.status = "failed";
          job.lastError = "Worker did not finish (reclaimed as retryable)";
          job.nextAttemptAt = new Date();
          job.updatedAt = now();
          count += 1;
        }
      }
      return count;
    },
    async resetToPending(recipeId: number) {
      const job = jobs.get(recipeId);
      if (!job) return null;
      job.status = "pending";
      job.attempts = 0;
      job.lastError = null;
      job.nextAttemptAt = null;
      job.updatedAt = now();
      return { ...job };
    },
    async getJob(recipeId: number) {
      const job = jobs.get(recipeId);
      return job ? { ...job } : null;
    },
    async listJobs(status?: RecipeImageJobStatus) {
      return [...jobs.values()]
        .filter((job) => !status || job.status === status)
        .map((job) => ({ ...job }));
    },
    async stats() {
      const stats: JobStats = { total: jobs.size, pending: 0, processing: 0, completed: 0, failed: 0, retryable: 0 };
      for (const job of jobs.values()) {
        if (job.status === "pending") stats.pending += 1;
        else if (job.status === "processing") stats.processing += 1;
        else if (job.status === "completed") stats.completed += 1;
        else stats.failed += 1;
        if (isRetryable(job)) stats.retryable += 1;
      }
      return stats;
    },
  };
}


"use client";

import { RECIPE_IMAGE_PLACEHOLDER } from "@/lib/recipes/recipe-image-manifest";
import {
  resolveRecipeImage,
  type RecipeImageInput,
} from "@/lib/recipes/images";
import {
  retryRecipeImage,
  subscribeToImageStatus,
  type RecipeImageStatus,
} from "@/lib/recipes/image-status-poller";
import { cn } from "@/lib/utils";
import type { RecipeImageJobStatus } from "@/db/schema";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, RefreshCw } from "lucide-react";
import {
  useEffect,
  useState,
  type SyntheticEvent,
} from "react";

type ProviderPhoto = {
  imageUrl: string;
  photoUrl: string;
  photographer: string;
  photographerUrl: string;
  sourceName: string;
};

const photoRequests = new Map<string, Promise<ProviderPhoto | null>>();

const APPROVED_IMAGE_HOSTS = [
  "images.unsplash.com",
  "images.pexels.com",
];

function isApprovedPhoto(
  photo: ProviderPhoto | null,
): photo is ProviderPhoto {
  if (
    !photo ||
    !photo.imageUrl ||
    !photo.photoUrl ||
    !photo.photographer ||
    !photo.photographerUrl
  ) {
    return false;
  }

  try {
    const url = new URL(photo.imageUrl);

    return (
      url.protocol === "https:" &&
      APPROVED_IMAGE_HOSTS.includes(url.hostname)
    );
  } catch {
    return false;
  }
}

function recipePhotoSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function onRecipeImageError(
  event: SyntheticEvent<HTMLImageElement>,
): void {
  const element = event.currentTarget;

  if (element.dataset.fallbackApplied === "1") return;

  element.dataset.fallbackApplied = "1";
  element.src = RECIPE_IMAGE_PLACEHOLDER;
}

export function useRecipeImageStatus(
  recipeId: number | null | undefined,
  initial?: RecipeImageJobStatus,
) {
  const [live, setLive] = useState<RecipeImageStatus | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const shouldPoll =
    recipeId != null &&
    (initial === "pending" ||
      initial === "processing" ||
      live?.status === "pending" ||
      live?.status === "processing");

  useEffect(() => {
    if (!shouldPoll || recipeId == null) return;

    return subscribeToImageStatus(recipeId, (status) => {
      setLive(status);
    });
  }, [shouldPoll, recipeId]);

  const status: RecipeImageJobStatus =
    live?.status ??
    (initial as RecipeImageJobStatus | undefined) ??
    "completed";

  async function retry() {
    if (recipeId == null) return;

    setRetrying(true);
    setRetryError(null);

    try {
      const result = await retryRecipeImage(recipeId);

      if (result.ok && result.status) {
        setLive({
          recipeId,
          status: result.status,
          imageUrl: result.imageUrl ?? null,
          resolvedSrc: result.imageUrl ?? RECIPE_IMAGE_PLACEHOLDER,
          isPlaceholder: !result.imageUrl,
          attempts: 1,
          maxAttempts: 3,
          lastError: result.error ?? null,
          canRetry: result.status === "failed",
        });
      } else {
        setRetryError(
          result.error ?? "Image generation failed. Please try again.",
        );
      }
    } catch {
      setRetryError("Image generation failed. Please try again.");
    } finally {
      setRetrying(false);
    }
  }

  return { status, live, retry, retrying, retryError };
}

export function RecipeImage({
  recipe,
  alt,
  className,
  loading = "lazy",
  status,
  recipeId,
  allowRetry = false,
  compact = false,
  allowUnsplashFallback = false,
}: {
  recipe: RecipeImageInput;
  alt?: string;
  className?: string;
  loading?: "lazy" | "eager";
  status?: RecipeImageJobStatus;
  recipeId?: number | null;
  allowRetry?: boolean;
  compact?: boolean;
  allowUnsplashFallback?: boolean;
}) {
  const resolved = resolveRecipeImage(recipe);

  // A valid stored recipe image should be displayed even if the
  // image-generation status in the database is stale.
  const hasStoredImage = resolved !== RECIPE_IMAGE_PLACEHOLDER;

  const [failed, setFailed] = useState(false);
  const [providerPhoto, setProviderPhoto] =
    useState<ProviderPhoto | null>(null);

  const {
    status: liveStatus,
    live,
    retry,
    retrying,
    retryError,
  } = useRecipeImageStatus(recipeId ?? recipe.id ?? null, status);

  const slug = recipePhotoSlug(recipe.name);
  const storageKey = `smartkitchen-unsplash:${slug}`;

  // Reset image state when the displayed recipe changes.
  useEffect(() => {
    setFailed(false);
    setProviderPhoto(null);
  }, [recipe.id, recipe.name]);

  // Unsplash is strictly opt-in.
  // Local images and placeholders never trigger requests by default.
  useEffect(() => {
    if (
      !allowUnsplashFallback ||
      resolved !== RECIPE_IMAGE_PLACEHOLDER ||
      (live?.status === "completed" && live.imageUrl)
    ) {
      return;
    }

    let active = true;

    // Read and validate cached provider photo.
    try {
      const saved = localStorage.getItem(storageKey);

      if (saved) {
        const parsed = JSON.parse(saved) as ProviderPhoto;

        if (isApprovedPhoto(parsed)) {
          setProviderPhoto(parsed);
          return;
        }

        localStorage.removeItem(storageKey);
      }
    } catch {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // Browser storage is optional.
      }
    }

    let request = photoRequests.get(slug);

    if (!request) {
      const newRequest = fetch(
        `/api/recipes/unsplash?q=${encodeURIComponent(
          recipe.name,
        )}&cuisine=${encodeURIComponent(recipe.cuisine ?? "")}`,
      )
        .then(async (response) => {
          if (!response.ok) {
            throw new Error("Unsplash photo request failed");
          }

          const payload = (await response.json()) as {
            photo?: ProviderPhoto | null;
          };

          const photo = payload.photo ?? null;

          if (!isApprovedPhoto(photo)) {
            return null;
          }

          return photo;
        })
        .catch((error) => {
          console.error("Recipe photo request failed:", error);
          return null;
        });

      request = newRequest;
      photoRequests.set(slug, newRequest);

      void newRequest.then((photo) => {
        if (!photo && photoRequests.get(slug) === newRequest) {
          photoRequests.delete(slug);
        }
      });
    }

    void request.then((photo) => {
      if (!active || !photo || !isApprovedPhoto(photo)) return;

      setProviderPhoto(photo);
      setFailed(false);

      try {
        localStorage.setItem(storageKey, JSON.stringify(photo));
      } catch {
        // Browser storage is optional.
      }
    });

    return () => {
      active = false;
    };
  }, [
    allowUnsplashFallback,
    resolved,
    recipe.name,
    recipe.cuisine,
    recipe.id,
    slug,
    storageKey,
    live?.status,
    live?.imageUrl,
  ]);

  const finalSrc = failed
    ? RECIPE_IMAGE_PLACEHOLDER
    : live?.status === "completed" && live.imageUrl
      ? live.imageUrl
      : providerPhoto?.imageUrl ?? resolved;

  // Only show the generation screen when no stored image exists.
  if (
    !hasStoredImage &&
    (liveStatus === "pending" || liveStatus === "processing")
  ) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={`Generating photo for ${recipe.name}`}
        data-image-state={liveStatus}
        className={cn(
          "skeleton relative flex items-center justify-center overflow-hidden",
          className,
        )}
      >
        <span
          className={cn(
            "rounded-full bg-[#FFFCF7]/90 font-semibold text-[#76675D] shadow-sm",
            compact
              ? "px-2 py-0.5 text-[10px]"
              : "px-3 py-1 text-[11px]",
          )}
        >
          {liveStatus === "processing"
            ? "Chef Pip is photographing your dish…"
            : "Queued for photo generation…"}
        </span>
      </div>
    );
  }

  // Only show the failed-generation screen when no stored image exists.
  if (
    !hasStoredImage &&
    liveStatus === "failed" &&
    !providerPhoto
  ) {
    return (
      <div
        role="status"
        aria-label={`Photo unavailable for ${recipe.name}`}
        data-image-state="failed"
        className={cn(
          "relative flex flex-col items-center justify-center gap-1.5 overflow-hidden bg-[#F5ECE2] text-center",
          className,
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={RECIPE_IMAGE_PLACEHOLDER}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover opacity-70"
        />

        <span className="relative z-10 inline-flex items-center gap-1.5 rounded-full bg-[#FFFCF7]/95 px-2.5 py-1 text-[10px] font-bold text-[#8E3C15] shadow-sm">
          <AlertTriangle className="h-3 w-3" />
          {retryError || live?.lastError
            ? "Photo unavailable"
            : "No photo yet"}
        </span>

        {allowRetry && (
          <button
            type="button"
            onClick={() => void retry()}
            disabled={retrying}
            className="relative z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#F47B43] px-3 py-1 text-[10px] font-bold text-white shadow-sm transition hover:bg-[#F06424] disabled:opacity-60"
          >
            <RefreshCw
              className={cn("h-3 w-3", retrying && "animate-spin")}
            />
            {retrying
              ? "Generating…"
              : retryError || live?.lastError
                ? "Retry image"
                : "Generate AI photo"}
          </button>
        )}

        <AnimatePresence>
          {retryError && (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="relative z-10 max-w-[90%] text-[9px] leading-tight text-[#8E3C15]"
            >
              {retryError}
            </motion.p>
          )}
        </AnimatePresence>

        {live?.lastError && !retryError && allowRetry && (
          <p className="relative z-10 max-w-[90%] text-[9px] leading-tight text-[#76675D]">
            {live.lastError}
          </p>
        )}
      </div>
    );
  }

  return (
    <span className="relative block h-full w-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={finalSrc}
        alt={alt ?? (failed ? "Recipe photo unavailable" : recipe.name)}
        loading={loading}
        className={className}
        onError={(event) => {
          const currentSrc = event.currentTarget.src;

          if (
            providerPhoto &&
            currentSrc === providerPhoto.imageUrl
          ) {
            try {
              localStorage.removeItem(storageKey);
            } catch {
              // Browser storage is optional.
            }

            photoRequests.delete(slug);
            setProviderPhoto(null);
            setFailed(false);
            return;
          }

          setFailed(true);
          onRecipeImageError(event);
        }}
      />

      {providerPhoto && !failed && (
        <span className="absolute bottom-1 left-1 z-20 rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-white">
          Photo by {providerPhoto.photographer}
        </span>
      )}
    </span>
  );
}

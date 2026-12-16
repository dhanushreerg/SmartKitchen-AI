
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type UnsplashPhoto = {
  urls?: {
    small?: string;
    regular?: string;
  };
  links?: {
    html?: string;
  };
  user?: {
    name?: string;
    links?: {
      html?: string;
    };
  };
};

type ProviderPhoto = {
  imageUrl: string;
  photoUrl: string;
  photographer: string;
  photographerUrl: string;
  sourceName: string;
};

type CacheEntry = {
  value: { photo: ProviderPhoto };
  expiresAt: number;
};

const memoryCache = new Map<string, CacheEntry>();
const CACHE_TTL = 1000 * 60 * 60 * 24;

function isValidUnsplashUrl(value?: string): value is string {
  if (!value) return false;

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      url.hostname === "images.unsplash.com"
    );
  } catch {
    return false;
  }
}

function buildAttributionUrl(url: string): string {
  const result = new URL(url);

  result.searchParams.set("utm_source", "smartkitchen_ai");
  result.searchParams.set("utm_medium", "referral");

  return result.toString();
}

async function searchUnsplash(
  query: string,
  accessKey: string,
): Promise<UnsplashPhoto[]> {
  const endpoint = new URL(
    "https://api.unsplash.com/search/photos",
  );

  endpoint.searchParams.set("query", query);
  endpoint.searchParams.set("per_page", "10");
  endpoint.searchParams.set("orientation", "landscape");

  const response = await fetch(endpoint.toString(), {
    headers: {
      Authorization: `Client-ID ${accessKey}`,
      "Accept-Version": "v1",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const errorText = await response.text();

    console.error(
      "Unsplash API error:",
      response.status,
      errorText,
    );

    throw new Error(
      response.status === 429
        ? "Unsplash rate limit reached."
        : `Unsplash returned status ${response.status}.`,
    );
  }

  const data = (await response.json()) as {
    results?: UnsplashPhoto[];
  };

  return data.results ?? [];
}

function selectPhoto(
  results: UnsplashPhoto[],
): ProviderPhoto | null {
  for (const photo of results) {
    const imageUrl = photo.urls?.regular;
    const photoUrl = photo.links?.html;
    const photographer = photo.user?.name;
    const photographerUrl = photo.user?.links?.html;

    if (
      !isValidUnsplashUrl(imageUrl) ||
      !photoUrl ||
      !photographer ||
      !photographerUrl
    ) {
      continue;
    }

    return {
      imageUrl,
      photoUrl: buildAttributionUrl(photoUrl),
      photographer,
      photographerUrl: buildAttributionUrl(photographerUrl),
      sourceName: "Unsplash",
    };
  }

  return null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const name = (searchParams.get("q") ?? "")
    .trim()
    .slice(0, 100);

  const cuisine = (searchParams.get("cuisine") ?? "")
    .trim()
    .slice(0, 50);

  if (!name) {
    return NextResponse.json(
      { error: "Recipe name is required." },
      { status: 400 },
    );
  }

  const key = `${name.toLowerCase()}|${cuisine.toLowerCase()}`;

  const cached = memoryCache.get(key);

  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.value, {
      headers: {
        "Cache-Control": "public, max-age=3600",
      },
    });
  }

  if (cached) {
    memoryCache.delete(key);
  }

  const accessKey = process.env.UNSPLASH_ACCESS_KEY;

  if (!accessKey) {
    console.error("UNSPLASH_ACCESS_KEY is missing.");

    return NextResponse.json(
      { error: "Unsplash is not configured on the server." },
      { status: 503 },
    );
  }

  const queries = [
    `${name} ${cuisine} Indian food`,
    `${name} food`,
    `${name} traditional dish`,
  ].filter(
    (query, index, array) =>
      query.trim() && array.indexOf(query) === index,
  );

  try {
    for (const query of queries) {
      const results = await searchUnsplash(query, accessKey);
      const photo = selectPhoto(results);

      if (photo) {
        const value = { photo };

        memoryCache.set(key, {
          value,
          expiresAt: Date.now() + CACHE_TTL,
        });

        return NextResponse.json(value, {
          headers: {
            "Cache-Control": "public, max-age=3600",
          },
        });
      }
    }

    return NextResponse.json(
      { photo: null },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("Unsplash search failed:", error);

    return NextResponse.json(
      {
        photo: null,
        error:
          error instanceof Error
            ? error.message
            : "Unable to reach Unsplash.",
      },
      { status: 502 },
    );
  }
}

/**
 * Verified recipe identity → local photograph manifest.
 *
 * Single source of truth for Priority 1 (verified local imagery). Each asset is
 * bound to exactly one recipe slug derived from the recipe title, so an image can
 * never be assigned to a recipe "because it exists in the public folder". The
 * `alt` text records what the photograph actually shows, which keeps every
 * mapping auditable (and is asserted by tests).
 */

export const RECIPE_IMAGE_BASE = "/images/recipes";

/** Neutral, dish-agnostic placeholder shown only until a real photo is generated. */
export const RECIPE_IMAGE_PLACEHOLDER = `${RECIPE_IMAGE_BASE}/placeholder-plate.svg`;

export interface VerifiedRecipeImage {
  /** What the local dish artwork depicts. */
  alt: string;
  extension?: "jpg" | "webp" | "png";
}

export const VERIFIED_RECIPE_IMAGES: Record<string, VerifiedRecipeImage> = {
  "cheese-tomato-omelette": { alt: "fluffy omelette with melted cheese, tomato and herbs" },
  "egg-cheese-sandwich": { alt: "egg and cheese sandwich on toasted bread" },
  shakshuka: { alt: "shakshuka with poached eggs, tomatoes and spices in a skillet" },
  "masala-omelette": { alt: "omelette served on a white plate" },
  "grilled-cheese": { alt: "grilled cheese sandwiches in a non-stick pan" },
  "tomato-cheese-toast": { alt: "toasted bread topped with cheese and cherry tomatoes" },
  "french-toast": { alt: "golden french toast with berries and syrup" },
  "masala-toast": { alt: "toasted sandwich filled with vegetables and cheese" },
  "vegetable-sandwich": { alt: "stacked sandwiches filled with fresh vegetables" },
  "paneer-sandwich": { alt: "grilled paneer sandwich with dipping sauces" },
  "paneer-bhurji": { alt: "spiced scrambled paneer with tomatoes and herbs" },
  "tomato-pasta": { alt: "spaghetti with fresh tomato sauce and basil" },
  "pasta-arrabbiata": { alt: "penne arrabbiata with ripe tomatoes and herbs" },
  "aloo-fry": { alt: "golden roasted potato wedges with crispy texture" },
  "aloo-paratha": { alt: "flaky parathas with butter and cilantro" },
  "vegetable-fried-rice": { alt: "fried rice bowl with mixed vegetables" },
  "egg-fried-rice": { alt: "fried rice with a fried egg and vegetables" },
  "chickpea-salad": { alt: "chickpea salad with fresh tomatoes and cucumbers" },
  "greek-salad": { alt: "salad with cucumber, tomato, onion, feta and olive oil" },
  "vegetable-upma": { alt: "indian upma served with chutneys and sambar" },
  poha: { alt: "indian poha with peanuts and herbs" },
  "spinach-egg-scramble": { alt: "scrambled eggs with greens on a breakfast plate" },
  "caprese-toast": { alt: "caprese bruschetta with tomatoes, mozzarella and basil on toast" },
  "onion-tomato-curry": { alt: "simmered onion tomato curry in a pan" },
  "garlic-butter-pasta": { alt: "pasta with creamy garlic sauce and vegetables" },
  "veggie-omelette-wrap": { alt: "breakfast wrap with scrambled eggs, cheese and vegetables" },
  "potato-cheese-balls": { alt: "golden fried cheese balls with dipping sauce" },
  "tomato-soup": { alt: "creamy tomato soup garnished with croutons and parsley" },
  "chicken-stir-fry": { alt: "chicken stir fry with vegetables cooked in a wok" },
  "chicken-curry": { alt: "indian chicken curry garnished with fresh cilantro" },
  "veg-quesadilla": { alt: "grilled quesadilla with guacamole topping" },
  "bean-tacos": { alt: "mexican tacos served with guacamole and tortilla chips" },
  "mushroom-stir-fry": { alt: "sautéed mushrooms with herbs in a frying pan" },
  "avocado-toast": { alt: "avocado mash on toasted bread" },
  "lentil-dal": { alt: "indian lentil curry garnished with dried chilies and cilantro" },
  "veggie-scramble-bowl": { alt: "breakfast plate with eggs, potatoes, tomatoes and spinach" },
  "cheese-quesadilla": { alt: "cheese-filled quesadilla on a plate" },
  "spinach-tomato-pasta": { alt: "pasta with fresh tomato sauce, spinach and grated cheese" },
  "egg-curry": { alt: "spicy indian egg curry garnished with cilantro" },
  "breakfast-burrito": { alt: "breakfast burrito with scrambled eggs and potatoes" },
  "garlic-bread": { alt: "garlic bread with melted cheese garnished with parsley" },
  "potato-hash": { alt: "golden potatoes sizzling in a cast iron skillet" },
  "mediterranean-egg-plate": { alt: "plate with eggs, tomatoes, cucumbers, olives and cheese" },
  "tofu-scramble": { alt: "tofu and vegetable stir fry" },
  "cheese-tomato-melt": { alt: "melted cheese and tomato toast on a rustic plate" },
  "simple-fried-eggs-on-toast": { alt: "sunny-side-up egg on toast with fresh greens" },
  "stovetop-chili": { alt: "homemade chili garnished with fresh parsley" },
  "creamy-tomato-pasta": { alt: "pasta in creamy roasted tomato sauce with basil" },
  "vegetable-oats-chilla": { alt: "savory oats pancakes with vegetables and dip" },

  // Newly added local PNG photographs
  "akki-rotti": { alt: "Akki rotti served as a traditional rice flour flatbread", extension: "png" },
  "andhra-chicken-curry": { alt: "Andhra-style chicken curry", extension: "png" },
  "baingan-bharta": { alt: "Roasted eggplant baingan bharta", extension: "png" },
  "bisi-bele-bath": { alt: "Karnataka-style bisi bele bath rice and lentil dish", extension: "png" },
  "cabbage-thoran": { alt: "Cabbage thoran with coconut", extension: "png" },
  "chana-sundal": { alt: "South Indian chickpea sundal", extension: "png" },
  "chicken-chettinad": { alt: "Chettinad-style chicken curry", extension: "png" },
  "chole-masala": { alt: "Chole masala chickpea curry", extension: "png" },
  "egg-bhurji": { alt: "Indian spiced scrambled eggs", extension: "png" },
  "gutti-vankaya": { alt: "Andhra stuffed eggplant curry", extension: "png" },
  "hesaru-bele-kosambari": { alt: "Hesaru bele kosambari lentil salad", extension: "png" },
  "kadala-curry": { alt: "Kerala kadala curry with black chickpeas", extension: "png" },
  "karnataka-vegetable-saaru": { alt: "Karnataka-style vegetable saaru", extension: "png" },
  "kerala-avial": { alt: "Kerala avial mixed vegetable curry", extension: "png" },
  "kerala-fish-curry": { alt: "Kerala-style fish curry", extension: "png" },
  "khaman-dhokla": { alt: "Gujarati khaman dhokla", extension: "png" },
  "lemon-rice": { alt: "South Indian lemon rice", extension: "png" },
  "maddur-vada": { alt: "Karnataka Maddur vada fritters", extension: "png" },
  "masala-corn-bowl": { alt: "Spiced masala corn bowl", extension: "png" },
  "methi-thepla": { alt: "Gujarati methi thepla flatbread", extension: "png" },
  "neer-dosa": { alt: "Soft Karnataka neer dosa", extension: "png" },
  "palak-paneer": { alt: "Palak paneer spinach and cottage cheese curry", extension: "png" },
  "paneer-tikka-skillet": { alt: "Paneer tikka cooked with spices in a skillet", extension: "png" },
  "pepper-chicken-dry": { alt: "Pepper chicken dry preparation", extension: "png" },
  "pesarattu": { alt: "Andhra pesarattu green gram dosa", extension: "png" },
  "pulihora": { alt: "South Indian tamarind pulihora rice", extension: "png" },
  "ragi-mudde-with-bassaru": { alt: "Ragi mudde served with bassaru", extension: "png" },
  "ragi-rotti": { alt: "Karnataka ragi rotti flatbread", extension: "png" },
  "rajma-chawal": { alt: "Rajma curry served with rice", extension: "png" },
  "spinach-egg-curry": { alt: "Spinach and egg curry", extension: "png" },
  "sprouts-chaat": { alt: "Sprouts chaat with fresh vegetables and spices", extension: "png" },
  "tomato-pappu": { alt: "Andhra tomato pappu lentil dal", extension: "png" },
  "vegetable-kootu": { alt: "South Indian vegetable kootu", extension: "png" },
  "vegetable-pulao": { alt: "Vegetable pulao rice", extension: "png" },
  "ven-pongal": { alt: "South Indian ven pongal rice and lentil dish", extension: "png" },  adai: {
    alt: "traditional South Indian adai served on a plate",
    extension: "png",
  },
  "hyderabadi-vegetable-biryani": {
    alt: "Hyderabadi vegetable biryani served with vegetables and spices",
    extension: "png",
  },
};

/** All verified local asset paths. */
export const VERIFIED_IMAGE_PATHS: ReadonlySet<string> = new Set(
  Object.entries(VERIFIED_RECIPE_IMAGES).map(
    ([slug, image]) => `${RECIPE_IMAGE_BASE}/${slug}.${image.extension ?? "jpg"}`,
  ),
);

/**
 * Landing-page artwork. These are hero/preview images, never valid per-recipe
 * dish photos, so they are rejected outright to stop "popular dish" fallbacks.
 */
export const LANDING_ONLY_IMAGES: ReadonlySet<string> = new Set([
  "/images/hero-kitchen.jpg",
  "/images/preview-tomato-pasta.jpg",
  "/images/preview-avocado-toast.jpg",
  "/images/preview-rice-bowl.jpg",
  "/images/preview-paneer-bowl.jpg",
  "/images/preview-oats-chilla.jpg",
  "/images/preview-mediterranean-salad.jpg",
  "/images/preview-omelette.jpg",
  "/images/preview-curry-stew.jpg",
]);

/**
 * The only preview photos that genuinely depict a recipe. Anything not in this
 * map must never borrow a preview image.
 */
export const GENUINE_PREVIEW_MATCHES: Readonly<Record<string, string>> = {
  "creamy-tomato-pasta": "/images/preview-tomato-pasta.jpg",
  "avocado-toast": "/images/preview-avocado-toast.jpg",
  "vegetable-fried-rice": "/images/preview-rice-bowl.jpg",
  "paneer-bhurji": "/images/preview-paneer-bowl.jpg",
  "vegetable-oats-chilla": "/images/preview-oats-chilla.jpg",
  "greek-salad": "/images/preview-mediterranean-salad.jpg",
};

export function genuinePreviewForRecipe(name: string): string | null {
  return GENUINE_PREVIEW_MATCHES[recipeSlug(name)] ?? null;
}

/** Server-generated photo path for an exact recipe slug, e.g. `vegetable-manchurian.webp`. */
export function generatedImagePath(name: string, extension = "webp"): string {
  return `${RECIPE_IMAGE_BASE}/${recipeSlug(name)}.${extension}`;
}

/** Persistent object-storage hosts allowed for generated assets. */
export const GENERATED_STORAGE_HOST_SUFFIXES: readonly string[] = [
  ".public.blob.vercel-storage.com",
  ".blob.core.windows.net",
];

const GENERATED_FILENAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(webp|png|jpe?g)$/;

export function isGeneratedStorageUrl(path: string): boolean {
  if (!path.startsWith("https://")) return false;
  try {
    const { hostname } = new URL(path);
    return GENERATED_STORAGE_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
  } catch {
    return false;
  }
}

/**
 * Recipe-specific pipeline output (AI-generated), regardless of dish.
 * Accepts local `/images/recipes/<slug>.<ext>` and persistent blob URLs.
 */
export function isGeneratedRecipeAsset(path: string | null | undefined): boolean {
  if (!path) return false;
  if (path.startsWith(`${RECIPE_IMAGE_BASE}/`)) {
    return GENERATED_FILENAME_RE.test(path.slice(RECIPE_IMAGE_BASE.length + 1));
  }
  if (isGeneratedStorageUrl(path)) {
    const tail = path.split("?")[0].split("/").pop() ?? "";
    return GENERATED_FILENAME_RE.test(tail);
  }
  return false;
}

/** A generated asset belongs to a recipe only if its filename slug matches. */
export function generatedAssetMatchesRecipe(path: string, name: string): boolean {
  const slug = recipeSlug(name);
  if (!slug) return false;
  const tail = path.split("?")[0].split("/").pop() ?? "";
  const base = tail.replace(/\.(webp|png|jpe?g)$/i, "").toLowerCase();
  return base === slug;
}

/** Hosts allowed for Priority 2 provider results. */
export const ALLOWED_IMAGE_HOSTS: readonly string[] = [
  "images.pexels.com",
  "images.unsplash.com",
];

export function recipeSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

/** Priority 1: the verified photo registered for this exact recipe identity. */
export function verifiedImageForRecipe(name: string): string | null {
  const slug = recipeSlug(name);
  return Object.prototype.hasOwnProperty.call(VERIFIED_RECIPE_IMAGES, slug)
    ? `${RECIPE_IMAGE_BASE}/${slug}.${VERIFIED_RECIPE_IMAGES[slug].extension ?? "jpg"}`
    : null;
}

export function verifiedImageAlt(name: string): string | null {
  return VERIFIED_RECIPE_IMAGES[recipeSlug(name)]?.alt ?? null;
}

/** Remote assets must come from an approved provider host, never arbitrary URLs. */
export function isExternalRecipeAsset(path: string): boolean {
  return ALLOWED_IMAGE_HOSTS.some((host) => path.startsWith(`https://${host}/`));
}

/**
 * Is this path safe to render as this recipe's photo?
 * Verified local assets and approved provider assets qualify; landing artwork,
 * legacy broken paths and arbitrary URLs do not.
 */
export function isVerifiedRecipeAsset(path: string | null | undefined): boolean {
  if (!path) return false;
  if (LANDING_ONLY_IMAGES.has(path)) return false;
  if (VERIFIED_IMAGE_PATHS.has(path)) return true;
  if (isGeneratedRecipeAsset(path)) return true;
  return isExternalRecipeAsset(path);
}

/** A stored asset only stays valid if it belongs to this recipe's identity. */
export function assetMatchesRecipe(path: string, name: string): boolean {
  // Server-generated photos are recipe-specific by construction (slug filenames).
  if (isGeneratedRecipeAsset(path)) return generatedAssetMatchesRecipe(path, name);
  const expected = verifiedImageForRecipe(name);
  if (expected && path === expected) return true;
  // The single preview photo that genuinely depicts this dish, if any.
  const genuinePreview = genuinePreviewForRecipe(name);
  if (genuinePreview) return path === genuinePreview;
  if (expected) return false;
  // AI-generated or provider-backed rows keep their own verified asset.
  return isExternalRecipeAsset(path) || path === RECIPE_IMAGE_PLACEHOLDER;
}

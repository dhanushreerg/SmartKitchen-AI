# SmartKitchen AI

**Intelligent Recipe Generation & Ingredient Optimization**

SmartKitchen AI answers: *“What can I cook with what I already have?”*

It is not a simple recipe-search site or generic chatbot. The product combines computer vision, NLP, deterministic optimization, and contextual AI assistance into an explainable kitchen decision system.

---

## Why this is an AI project

SmartKitchen AI combines:

1. **Computer vision** for ingredient recognition from fridge photos (requires a configured vision API)  
2. **NLP** for natural-language intent extraction (“vegetarian dinner under 20 minutes”)  
3. **AI recipe generation** when database matches are weak  
4. **Context-aware substitution** grounded in recipe context  
5. **Deterministic optimization/ranking** for transparent match scores  
6. **Personalization** from favorites, views, and cooked history  

> The scoring algorithm itself is **not** claimed as machine learning. Ranking is deterministic and explainable. LLMs never invent the match percentage.

---

## Features

- **Diet-Based Recommendation System** (`/diet`) — multi-select dietary types, nutritional goals, specialized diets, and additional preferences
- Pantry management with quantity, unit, category, expiry
- Ingredient normalization & synonym mapping
- AI fridge scanner (real vision API inference; no fabricated offline detections)
- 40+ seeded multi-cuisine recipes
- Deterministic RecipeMatchingEngine
- Quantity-aware availability (full / partial / missing)
- Optional vs required ingredient handling
- Explainable SmartKitchen Score breakdown
- Natural-language recipe search
- AI recipe generator (clearly labeled ✨, dietary-validated)
- Contextual ingredient substitutions
- Shopping list from missing ingredients
- Waste-reduction ranking for expiring items
- User preferences & soft personalization
- Dashboard analytics
- Responsive mobile/desktop UI

---

## Diet-Based Recommendation System

SmartKitchen AI evaluates every recipe against the user's full diet profile before displaying it.

### Dietary Preference Selection

The user can select **multiple compatible** preferences on `/diet` or in **Profile → Diet-Based Preferences**:

**General dietary types**
- No restriction / Vegetarian / Vegan / Eggetarian / Pescatarian / Jain / Non-vegetarian

**Fitness & nutrition goals**
- High Protein (≥25g) / Muscle Building (≥30g + balanced calories) / Weight Loss / Low Calorie (≤350 kcal) / Low Carbohydrate (≤25g) / Low Fat (≤12g) / Low Sugar (≤10g)

**Specialized diets**
- Keto (carbs ≤ 20g) / Mediterranean / Gluten-Free / Dairy-Free

**Additional preferences**
- Budget-Friendly / Quick Meals (≤ 20 min)

### How dietary rules work

1. **Hard constraints** (recipes are excluded — never recommended as compliant):
   - Dietary type restrictions (vegetarian/vegan/eggetarian/pescatarian/jain)
   - Specialized diets as restrictions (gluten_free, dairy_free, keto)
   - Declared allergies (also allergen-tagged recipe ingredients)
   - Disliked ingredients
   - Vegan consistency check (non-vegetarian tags excluded)

2. **Soft goals** (scored, not filtered):
   - Nutrition goals evaluated as suitability scores (protein/calorie/carb/fat/sugar thresholds)
   - Meditarranean fit, quick meals, budget-friendly staple ratios
   - Diet-compliance bonus for clean matches

3. **Explainability**: each recommendation shows why it matches the diet:
   `Meets high protein goal · Fits vegetarian · Quick meal in 18 min`

4. **Nutrition display**: every recipe shows calories/protein/carbs/fat from the dataset plus **estimated** fiber (~) and sugar (~), clearly flagged as estimates when not measured.

### Persistence

Preferences are persisted in `user_preferences.diet_preferences` (JSONB) so returning users keep their settings. Legacy single-diet selections are migrated automatically.

### AI generation integration

`/api/recipes/generate` passes the full diet profile (dietary types, goals, specialized, allergies, disliked, maxTime, mealType) to the AI generator. The generated recipe is **validated against the same diet rules** before being displayed. If the first AI attempt violates restrictions, one strict retry is attempted; otherwise a deterministic compliant fallback is returned. Generated recipes are tagged with compliance labels in the UI.



- Pantry management with quantity, unit, category, expiry
- Ingredient normalization & synonym mapping
- AI fridge scanner (real vision API inference; no fabricated offline detections)
- 40+ seeded multi-cuisine recipes
- Deterministic RecipeMatchingEngine
- Quantity-aware availability (full / partial / missing)
- Optional vs required ingredient handling
- Explainable SmartKitchen Score breakdown
- Natural-language recipe search
- AI recipe generator (clearly labeled ✨)
- Contextual ingredient substitutions
- Shopping list from missing ingredients
- Waste-reduction ranking for expiring items
- User preferences & soft personalization
- Dashboard analytics
- Responsive mobile/desktop UI

---

## Architecture

```
USER INPUT
  ↓
Ingredient Entry OR Image Upload
  ↓
Ingredient Extraction / Recognition   (IngredientDetectionService)
  ↓
Ingredient Normalization              (lib/ingredients)
  ↓
Recipe Candidate Retrieval            (Postgres + Drizzle)
  ↓
Ingredient Matching                   (RecipeMatchingEngine)
  ↓
Recipe Ranking / Optimization         (weighted deterministic score)
  ↓
Missing Ingredient Detection
  ↓
Substitution Engine
  ↓
Personalized Recommendation
  ↓
AI Explanation + optional Recipe Generation
```

### Separation of concerns

| Layer | Responsibility |
|-------|----------------|
| **VISION AI** | Identify ingredients from images |
| **LLM** | Intent extraction, generation, explanations, chat |
| **DETERMINISTIC ENGINE** | Matching, quantities, scoring, ranking, waste score |

---

## Scoring formula

Configurable weights (defaults):

```
Match Score =
  ingredientCoverage        × 0.45
+ pantryUtilization         × 0.20
+ missingIngredientPenalty  × 0.15
+ timeScore                 × 0.10
+ preferenceScore           × 0.10
+ wasteReduction            × 0.05
```

Categories:

- **Ready to Cook** — 100% required ingredients (quantity-sufficient)
- **Almost Ready** — high match, ≤2 missing
- **Needs Shopping** — lower coverage

---

## Tech stack

- **Frontend:** Next.js App Router, React, TypeScript, Tailwind CSS, Lucide
- **Backend:** Next.js Route Handlers
- **Database:** PostgreSQL via Drizzle ORM
- **AI:** OpenAI-compatible Chat + Vision APIs (optional)
- **Tests:** Vitest

---

## Project structure

```
src/
  app/                 # pages + API routes
  components/          # UI
  db/                  # schema, seed, client
  lib/
    ai/                # LLM + vision services
    ingredients/       # normalization
    matching/          # RecipeMatchingEngine
    recipes/           # recipe service
    substitutions/     # substitution KB + engine
  types/
tests/
```

---

## Database schema (Drizzle)

Core tables: `users`, `ingredients`, `pantry_items`, `recipes`, `recipe_ingredients`, `recipe_instructions`, `user_preferences`, `favorite_recipes`, `cooking_history`, `shopping_lists`, `shopping_list_items`, `ingredient_substitutions`, `image_scans`, `detected_ingredients`, `ai_recipes`.

---

## API endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET/POST | `/api/ingredients` | List / add pantry items |
| PUT/DELETE | `/api/ingredients/:id` | Update / delete item |
| POST | `/api/ingredients/demo` | Load demo pantry |
| POST | `/api/scan` | Fridge image detection |
| GET/POST | `/api/recipes/match` | Rank recipes |
| GET | `/api/recipes` | All recipes |
| GET | `/api/recipes/:id` | Recipe + match breakdown |
| POST | `/api/recipes/generate` | AI recipe generation |
| POST | `/api/substitutions` | Contextual substitutes |
| POST | `/api/chat` | Assistant / NL search |
| GET/POST/PATCH/DELETE | `/api/shopping-list` | Shopping list CRUD |
| GET | `/api/recommendations` | Dashboard recommendations |
| GET/POST | `/api/preferences` | User preferences |
| GET/POST | `/api/favorites` | Favorites + interaction tracking |
| GET/POST | `/api/seed` | Seed database |

---

## Setup

```bash
copy .env.example .env.local
npm install
npx drizzle-kit push
# optional: open app and hit /api/seed, or POST /api/seed
npm run dev
```

### Environment variables

```
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db
OPENAI_API_KEY=             # required for live fridge recognition and AI photo generation
# Optional aliases if you use separate provider keys:
VISION_API_KEY=
AI_API_KEY=
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
VISION_MODEL=gpt-5.4-mini
RECIPE_IMAGE_MODEL=gpt-image-2.5-flare
RECIPE_IMAGE_STORAGE=local
```

Without an AI key, live fridge recognition and AI recipe-photo generation are unavailable. The scanner reports that it cannot recognize the image; it never inserts sample or fabricated ingredients. Recipe matching/ranking continues to use the local PostgreSQL data.

---

## Demo workflow

1. Open **Dashboard → Try Demo Pantry**  
   Loads: 2 eggs, 2 tomatoes, 1 onion, bread, cheese, spinach (near expiry)
2. **Find Recipes** → see Ready / Almost / Needs Shopping ranked lists
3. Open **Cheese Tomato Omelette** → inspect score breakdown + “Why this recipe?”
4. **Scan Fridge** → analyze image → confirm detections → pantry updates → recipes refresh
5. On a partial match, ask **“I don’t have milk”** → contextual substitutes
6. **Create something with my ingredients** → ✨ AI Generated recipe

---

## Tests

```bash
npx vitest run
```

Covers normalization, coverage math, partial quantities, ranking order, optional ingredients, and substitutions.

---

## Security notes

- AI keys stay server-side only (`process.env`)
- Image uploads validate MIME type and size (8MB)
- Inputs validated with Zod
- No secrets in client bundles

---

## Future improvements

- Local ONNX/TF.js vision model behind `IngredientDetectionService`
- True collaborative-filtering recommender trained on cooking history
- Multi-user auth and shared household pantries
- Barcode scanning for packaged goods
- Nutrition optimization constraints (protein target, calorie cap)

---

## License

MIT — built as a production-style AI/ML portfolio & hackathon prototype.


---

## Repaired recipe image catalog

The 49 standard recipes retain their existing dish-specific local image assets. The 37 regional Indian recipes now each have a distinct bundled image asset under `public/images/recipes/`, registered by exact recipe slug in `src/lib/recipes/recipe-image-manifest.ts`. The regional assets are original dish-specific vector illustrations, not stock photographs. They are served from the application's own static assets and do not depend on external or expiring image URLs.

The seed process resolves the image by recipe name, so a regional recipe is seeded with its own asset instead of the shared neutral placeholder. Existing recipe rows in an already-populated PostgreSQL database are not automatically rewritten by the seed process; the image resolver prefers the verified manifest mapping at display time.

## Refrigerator image recognition

The scanner uses the OpenAI-compatible Chat Completions vision endpoint with `gpt-5.4-mini` by default. This model supports image input and the Chat Completions endpoint. Override it with `VISION_MODEL` if your provider account exposes a different vision-capable model.

Required server environment:
- `DATABASE_URL` — PostgreSQL connection string.
- `OPENAI_API_KEY` — server-side OpenAI API key (or use `VISION_API_KEY` / `AI_API_KEY` as aliases).
- `AI_BASE_URL` — defaults to `https://api.openai.com/v1`.
- `VISION_MODEL` — defaults to `gpt-5.4-mini`.

Create `.env.local` in the same folder as `package.json`, add `OPENAI_API_KEY=your_real_key` and your existing `DATABASE_URL`, then stop and restart `npm run dev`. Never paste the key into client-side code or commit `.env.local`.

The scanner sends the uploaded image as a base64 data URL at high detail, requests structured JSON, validates each returned item, normalizes ingredient names, and assigns a review flag to lower-confidence detections. Users can correct names and quantities or reject items before adding confirmed ingredients to the pantry. The existing recipe matcher then ranks recipes using the pantry inventory.

There is intentionally **no offline/demo ingredient fallback**. If the API key is missing or the provider fails, the scan reports an error and does not create invented detections. Confidence values are model estimates, not calibrated probabilities. No 90% accuracy claim is made: a labelled refrigerator-image evaluation set has not been supplied or run.

## Setup

1. Install Node.js 22 or a compatible supported Node.js release.
2. Copy `.env.example` to `.env.local`.
3. Set `DATABASE_URL` to your PostgreSQL database.
4. Set `VISION_API_KEY` (or one of the supported key aliases) to enable actual fridge scanning.
5. Install packages with `npm ci`.
6. Apply the existing Drizzle SQL migration in `drizzle/0001_smartkitchen_2_0.sql` to a new database, or use your existing migration process for an existing database.
7. Start development with `npm run dev`; create a production build with `npm run build`.

Do not commit `.env.local` or place API credentials in client-side variables. The downloadable source package intentionally excludes local secret files, `.next` build caches, and `node_modules`; `package-lock.json` is included for reproducible installation.


## Real recipe photo generation (regional recipes)

The regional SVG placeholders have been removed from the recipe manifest. To create actual photographs, configure `OPENAI_API_KEY` in `.env.local`, make sure PostgreSQL is running and the curated recipe rows are present, then run `npm run images:generate -- --limit 37 --concurrency 1`. The generator uses `gpt-image-2.5-flare` through the OpenAI Images API and saves each output locally as a recipe-slug `.webp` file. This operation makes paid API requests; review current image-generation pricing before running it. The generator does not fabricate a photo if the API is unavailable.

For Vercel/serverless deployment, set `RECIPE_IMAGE_STORAGE=blob` and `BLOB_READ_WRITE_TOKEN` before generating images so the resulting photo files are stored persistently. For local development, use `RECIPE_IMAGE_STORAGE=local`.
\n\nSee [SETUP.md](./SETUP.md) for exact Windows/PowerShell environment setup and the regional photo-generation command.\n
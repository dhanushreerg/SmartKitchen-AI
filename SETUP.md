# SmartKitchen AI — local configuration

## Fix `DATABASE_URL is required`

Create a file named `.env.local` in the project root (the same folder as `package.json`).
Do not create it inside `src/`.

Add your existing PostgreSQL connection string:

```env
DATABASE_URL="postgresql://postgres:YOUR_POSTGRES_PASSWORD@127.0.0.1:5432/YOUR_EXISTING_DATABASE"
```

Replace the password and database name with the values for your existing PostgreSQL setup.
Do not create a replacement database unless you intentionally want a separate empty database.

## Enable live refrigerator recognition

Add your own server-side OpenAI API key to the same `.env.local` file:

```env
OPENAI_API_KEY="your_real_api_key"
VISION_MODEL="gpt-5.4-mini"
```

`VISION_API_KEY` and `AI_API_KEY` are also accepted aliases. Do not put the key in a `NEXT_PUBLIC_` variable, React component, or source file. Do not share it in chat or commit `.env.local`.

After saving `.env.local`, stop the development server with `Ctrl+C` and restart:

```bash
npm run dev
```

If the scanner still reports that no key is configured, confirm that `.env.local` is in the project root and that the variable is spelled exactly `OPENAI_API_KEY`.

## Generate the regional recipe photographs

The 37 regional SVG illustrations have been removed. The 37 regional recipes are queued for individual AI-generated photographs. Once PostgreSQL and `OPENAI_API_KEY` are configured, first preview which database rows need photos:

```bash
npm run images:generate -- --dry-run
```

Then generate photos for all recipes that still have a placeholder, a legacy SVG, a missing image, or an invalid/unrecognized image path:

```bash
npm run images:generate -- --concurrency 1
```

The script now loads `.env.local` itself before initializing the database connection. It skips recipes that already have a verified curated photo or a valid generated/external photo, and it does not regenerate those images.

This uses the OpenAI Images API model `gpt-image-2.5-flare`, then writes each generated photo to `public/images/recipes/<recipe-slug>.webp` (or the original supported format if WebP normalization is unavailable). Review current API pricing before running the batch. Do not deploy until the script reports all 37 completed.

The generated images are real AI-generated dish photographs, not SVG illustrations. Image generation makes paid API requests, so check current API pricing and review the dry-run list before starting a batch.

For local development, set `RECIPE_IMAGE_STORAGE=local`. For a serverless deployment, configure persistent object storage before generating assets; local filesystem writes on serverless deployments are not persistent.

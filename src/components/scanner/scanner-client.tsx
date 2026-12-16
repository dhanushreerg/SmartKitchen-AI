"use client";

import { RecipeCard } from "@/components/recipes/recipe-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client";
import type { RankedRecipe } from "@/types";
import { Camera, Check, RefreshCw, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useRef, useState } from "react";

interface Detection {
  id?: number;
  name: string;
  canonicalName: string;
  confidence: number;
  estimatedQuantity: number;
  unit: string;
  needsConfirmation: boolean;
  accepted?: boolean;
}

export function ScannerClient() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState("image/jpeg");
  const [fileName, setFileName] = useState<string | undefined>();
  const [base64, setBase64] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [detections, setDetections] = useState<Detection[]>([]);
  const [provider, setProvider] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<"idle" | "preview" | "results" | "recipes">("idle");
  const [recipes, setRecipes] = useState<RankedRecipe[]>([]);
  const [dragOver, setDragOver] = useState(false);

  function readFile(file: File) {
    if (!file.type.startsWith("image/")) {
      setError("Please upload an image file (JPEG, PNG, WebP).");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("Image too large (max 8MB).");
      return;
    }
    setError(null);
    setMessage(null);
    setProvider(null);
    setModel(null);
    setFileName(file.name);
    setMimeType(file.type || "image/jpeg");
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      setPreview(result);
      setBase64(result);
      setStage("preview");
      setDetections([]);
      setRecipes([]);
    };
    reader.readAsDataURL(file);
  }

  async function analyze() {
    if (!base64) return;
    setAnalyzing(true);
    setError(null);
    setMessage("Analyzing your ingredients…");
    try {
      const data = await api<{
        detections: Detection[];
        provider: string;
        model: string;
        message: string;
      }>("/api/scan", {
        method: "POST",
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          fileName,
        }),
      });
      setProvider(data.provider);
      setModel(data.model);
      setMessage(data.message);
      setDetections(
        data.detections.map((d) => ({
          ...d,
          accepted: !d.needsConfirmation,
        })),
      );
      setStage("results");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Couldn't analyze this image. You can add ingredients manually.",
      );
      setMessage(null);
    } finally {
      setAnalyzing(false);
    }
  }

  async function addConfirmed(all = false) {
    const selected = detections.filter((d) => (all ? true : d.accepted !== false));
    const confirmed = all
      ? selected
      : selected.filter((d) => d.accepted || !d.needsConfirmation);

    if (confirmed.length === 0) {
      setError("Select at least one ingredient to add.");
      return;
    }

    setMessage("Adding ingredients to pantry…");
    await api("/api/ingredients", {
      method: "POST",
      body: JSON.stringify({
        items: confirmed.map((d) => ({
          name: d.name,
          quantity: d.estimatedQuantity,
          unit: d.unit,
        })),
      }),
    });

    setMessage("Finding the best recipes for you…");
    const matched = await api<{ recipes: RankedRecipe[] }>("/api/recipes/match", {
      method: "POST",
      body: JSON.stringify({ sort: "smart" }),
    });
    setRecipes(matched.recipes.slice(0, 9));
    setStage("recipes");
    setMessage(`${confirmed.length} ingredients added · recipes updated`);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 lg:px-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-deep">
          AI Fridge Scanner
        </p>
        <h1 className="mt-1 text-3xl font-semibold text-ink">Scan My Fridge</h1>
        <p className="mt-1 text-sm text-muted">
          Upload or capture a photo. The modular IngredientDetectionService returns structured
          detections with confidence scores.
        </p>
      </div>

      <Card>
        <CardContent className="p-6">
          <div
            className={`relative flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed p-8 text-center transition ${
              dragOver
                ? "border-brand bg-sage"
                : "border-line-strong bg-cream/70 hover:border-brand/60"
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) readFile(file);
            }}
            onClick={() => inputRef.current?.click()}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <div className="relative inline-block overflow-hidden rounded-2xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={preview}
                  alt="Fridge photo ready for analysis"
                  className="max-h-72 rounded-2xl object-contain shadow-md"
                />
                <AnimatePresence>
                  {analyzing && (
                    <motion.div
                      key="scan-line"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 h-1/3 bg-gradient-to-b from-transparent via-brand/35 to-transparent"
                      initial={{ top: "-35%" }}
                      animate={{ top: "100%" }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}
                    />
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <>
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-ivory shadow-sm">
                  <Upload className="h-6 w-6 text-brand-deep" />
                </div>
                <p className="font-medium text-ink">Drop a fridge photo here</p>
                <p className="mt-1 text-sm text-muted">or click to upload / use camera</p>
              </>
            )}
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readFile(file);
              }}
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => void analyze()} disabled={!preview || analyzing}>
              {analyzing ? (
                <>
                  <span className="relative mr-2 flex h-4 w-4 items-center justify-center">
                    <span className="scan-pulse absolute inset-0" />
                    <Camera className="h-4 w-4" />
                  </span>
                  Analyzing…
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" /> Analyze ingredients
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setPreview(null);
                setBase64(null);
                setDetections([]);
                setRecipes([]);
                setStage("idle");
                setMessage(null);
                setProvider(null);
                setModel(null);
                setError(null);
              }}
            >
              <RefreshCw className="h-4 w-4" /> Scan again
            </Button>
          </div>

          {message && (
            <p className="mt-4 rounded-2xl bg-sage px-4 py-3 text-sm text-sage-ink">
              {message}
              {provider ? ` · ${provider}${model ? ` (${model})` : ""}` : ""}
            </p>
          )}
          {error && (
            <p className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>
          )}
        </CardContent>
      </Card>

      {stage === "results" && (
        <Card>
          <CardHeader>
            <CardTitle>
              {detections.length === 0 ? "No ingredients identified" : `We detected ${detections.length} ingredient`}
              {detections.length > 0 && (detections.length === 1 ? "" : "s")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {detections.map((d, idx) => (
              <div
                key={`${d.canonicalName}-${idx}`}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-line-soft bg-cream/80 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-ink capitalize">{d.name}</p>
                    <Badge
                      variant={
                        d.confidence >= 0.85
                          ? "success"
                          : d.confidence >= 0.7
                            ? "warning"
                            : "danger"
                      }
                    >
                      {Math.round(d.confidence * 100)}%
                    </Badge>
                    {d.needsConfirmation && <Badge variant="warning">Needs confirmation</Badge>}
                  </div>
                  <p className="text-xs text-muted">
                    Est. qty {d.estimatedQuantity} {d.unit}
                  </p>
                  {d.needsConfirmation && (
                    <p className="mt-1 text-sm text-spice">
                      Is this {d.name}?
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={d.accepted !== false ? "primary" : "outline"}
                    onClick={() =>
                      setDetections((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, accepted: true } : x)),
                      )
                    }
                  >
                    <Check className="h-4 w-4" /> Yes
                  </Button>
                  <Button
                    size="sm"
                    variant={d.accepted === false ? "danger" : "outline"}
                    onClick={() =>
                      setDetections((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, accepted: false } : x)),
                      )
                    }
                  >
                    <X className="h-4 w-4" /> No
                  </Button>
                  <Input
                    className="w-44"
                    value={d.name}
                    aria-label="Correct ingredient name"
                    onChange={(e) =>
                      setDetections((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, name: e.target.value, canonicalName: e.target.value }
                            : x,
                        ),
                      )
                    }
                  />
                  <Input
                    className="w-20"
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={d.estimatedQuantity}
                    onChange={(e) =>
                      setDetections((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, estimatedQuantity: Number(e.target.value) }
                            : x,
                        ),
                      )
                    }
                  />
                </div>
              </div>
            ))}

            {detections.length > 0 && <div className="flex flex-wrap gap-2 pt-2">
              <Button variant="secondary" onClick={() => void addConfirmed(false)}>
                Add confirmed ingredients
              </Button>
              <Button variant="outline" onClick={() => inputRef.current?.click()}>
                Scan Again
              </Button>
            </div>}
          </CardContent>
        </Card>
      )}

      {stage === "recipes" && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">Best recipes for your scan</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recipes.map((r) => (
              <RecipeCard key={r.id} recipe={r} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

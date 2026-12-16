"use client";

import { BrandLogo } from "@/components/layout/global-navbar";
import { ChefPipMascot, FloatingIngredients, type MascotMood } from "@/components/mascot/chef-pot-mascot";
import { ChefPipOnboarding } from "@/components/onboarding/chef-pip-onboarding";
import { RecipeDetailModal } from "@/components/recipes/recipe-detail-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { onRecipeImageError } from "@/lib/recipes/RecipeImage";
import { api } from "@/lib/client";
import type { InspirationRecipe } from "@/lib/recipes/images";
import { titleCase } from "@/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  Heart,
  Leaf,
  ListChecks,
  Refrigerator,
  Replace,
  Salad,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Target,
  UtensilsCrossed,
  Wand2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

interface LandingPageProps {
  inspirationRecipes: InspirationRecipe[];
}

const QUICK_HIGHLIGHTS = [
  { icon: Camera, label: "AI Fridge Vision", detail: "Photo-to-pantry recognition" },
  { icon: Target, label: "Smart Match Engine", detail: "Deterministic coverage ranking" },
  { icon: Leaf, label: "Zero-Waste Boost", detail: "Prioritizes expiring items" },
  { icon: ShieldCheck, label: "Strict Diet & Allergy Shield", detail: "Hard-filtered safety" },
  { icon: Activity, label: "6-Macro Nutrition", detail: "Calories, protein, carbs, fat, fiber & sugar" },
];

const CAPABILITIES = [
  {
    id: "ingredient-management",
    code: "A",
    title: "Smart Ingredient Management",
    summary: "Keep your kitchen organized with effortless manual entry and AI vision scanning.",
    bullets: [
      "Add ingredients manually with automatic synonym normalization",
      "Upload fridge or counter photos for AI-based ingredient recognition",
      "Manage available pantry items with quantities, units & categories",
      "Track optional expiry dates and organize your kitchen inventory",
    ],
    href: "/pantry",
    cta: "Manage Pantry",
    secondaryHref: "/scanner",
    secondaryCta: "Scan Fridge",
    icon: Refrigerator,
    accent: "orange" as const,
    mascotReaction: "Drop in '2 eggs' or snap a fridge photo — I normalize everything neatly!",
  },
  {
    id: "recipe-generation",
    code: "B",
    title: "Intelligent Recipe Generation",
    summary: "Create custom AI-crafted dishes tailored to the exact ingredients in your kitchen.",
    bullets: [
      "Generate recipes using ingredients currently in your pantry",
      "Discover multiple culinary possibilities when standard recipes fall short",
      "Complete with ingredient quantities, prep & cook time, and serving size",
      "Step-by-step instructions validated against your dietary rules",
    ],
    href: "/generate",
    cta: "Generate AI Recipe",
    icon: Wand2,
    accent: "peach" as const,
    mascotReaction: "Unusual pantry combo? Let's invent a delicious diet-safe recipe together!",
  },
  {
    id: "waste-reduction",
    code: "C",
    title: "Food Waste Reduction",
    summary: "Cook what needs love first and keep fresh groceries out of the bin.",
    bullets: [
      "Automatically identify ingredients approaching their expiry dates",
      "Boost recipes that consume expiring produce with Waste Reduction Score",
      "Encourage cooking with existing pantry staples before shopping",
      "Suggest smart swaps using ingredients you already have on hand",
    ],
    href: "/dashboard",
    cta: "View Expiry Insights",
    icon: Leaf,
    accent: "sage" as const,
    mascotReaction: "Saving spinach before it wilts is my favorite superpower!",
  },
  {
    id: "recipe-customization",
    code: "D",
    title: "Personalized Recipe Customization",
    summary: "Shape every meal around your lifestyle, macros, allergies, and taste.",
    bullets: [
      "Combine compatible diets: Vegetarian, Vegan, Eggetarian, Jain, Keto & more",
      "Align meals with High-Protein, Weight-Loss, Low-Calorie & Gluten/Dairy-Free goals",
      "Customize by preferred cuisine, max cooking time, and serving size",
      "Enforce allergies and disliked ingredients as mandatory hard filters",
    ],
    href: "/diet",
    cta: "Customize My Diet",
    icon: SlidersHorizontal,
    accent: "orange" as const,
    mascotReaction: "Allergies and strict diets are treated as non-negotiable rules!",
  },
  {
    id: "recipe-matching",
    code: "E",
    title: "Smart Recipe Matching",
    summary: "Transparent, explainable scoring — never a random list or black-box guess.",
    bullets: [
      "Compare pantry quantities and compatible units against recipe needs",
      "Separate Ready-to-Cook dishes from Almost-Ready & shopping-needed meals",
      "Pinpoint exact missing or partial-quantity ingredients automatically",
      "Recommend recipe-contextual ingredient substitutions with confidence scores",
    ],
    href: "/recipes",
    cta: "Match My Ingredients",
    icon: Target,
    accent: "sage" as const,
    mascotReaction: "Every recipe gets an explainable score breakdown out of 100!",
  },
  {
    id: "nutritional-insights",
    code: "F",
    title: "Nutritional Insights",
    summary: "Make informed food choices with clear per-serving macro transparency.",
    bullets: [
      "View Calories, Protein, Carbohydrates, Fat, Fiber, and Sugar on recipes",
      "Filter and rank meals by minimum protein or maximum calorie targets",
      "Clearly distinguish verified dataset macros from estimated (~) fiber & sugar",
      "Prioritize nutritional suitability for fitness and wellness goals",
    ],
    href: "/diet",
    cta: "Explore Nutrition",
    icon: Activity,
    accent: "peach" as const,
    mascotReaction: "We always label estimated fiber & sugar honestly so you can trust the numbers!",
  },
  {
    id: "shopping-list",
    code: "G",
    title: "Shopping List Management",
    summary: "Buy only what you truly need — zero duplicate pantry purchases.",
    bullets: [
      "Automatically detect missing or partial ingredients from any recipe",
      "Add missing items to your shopping list in a single click",
      "Never recommend buying ingredients already stocked in your pantry",
      "Organize items by grocery category, adjust quantities & check off completed items",
    ],
    href: "/shopping-list",
    cta: "Open Shopping List",
    icon: ShoppingCart,
    accent: "orange" as const,
    mascotReaction: "Only missing gaps go on your list — what you own stays checked!",
  },
  {
    id: "favorites-personalization",
    code: "H",
    title: "Favorites & Personalization",
    summary: "Build your personal cookbook while SmartKitchen learns your culinary style.",
    bullets: [
      "Save favorite recipes with one tap for instant access anytime",
      "Persist dietary preferences, skill level & kitchen equipment in PostgreSQL",
      "Learn gently from viewed, liked, and cooked recipes over time",
      "Receive personalized recommendations without overriding ingredient availability",
    ],
    href: "/favorites",
    cta: "Saved Favorites",
    secondaryHref: "/profile",
    secondaryCta: "Chef Profile",
    icon: Heart,
    accent: "peach" as const,
    mascotReaction: "Every dish you heart helps me fine-tune your next meal idea!",
  },
];

const DIET_SHOWCASE_TAGS = [
  "Vegetarian",
  "Vegan",
  "Eggetarian",
  "Non-vegetarian",
  "Jain",
  "High-protein",
  "Weight-loss",
  "Low-calorie",
  "Keto",
  "Gluten-free",
  "Dairy-free",
];

const HOW_IT_WORKS_STEPS = [
  {
    step: "STEP 1",
    title: "Add Your Ingredients",
    description:
      "Manually enter ingredients with smart unit normalization or upload a fridge photo to identify ingredients using AI vision.",
    href: "/pantry",
    cta: "Add or Scan Ingredients",
    icon: Camera,
    badge: "Manual + AI Vision",
  },
  {
    step: "STEP 2",
    title: "Personalize Your Preferences",
    description:
      "Choose dietary preferences, nutritional goals, allergies, disliked foods, and cooking time requirements.",
    href: "/diet",
    cta: "Set Diet & Goals",
    icon: Salad,
    badge: "Combinable Rules",
  },
  {
    step: "STEP 3",
    title: "Discover Your Recipes",
    description:
      "Get intelligent, ranked recipe recommendations with substitution tips or generate personalized AI meals from what you have.",
    href: "/recipes",
    cta: "Explore Matches",
    icon: UtensilsCrossed,
    badge: "Rank + Generate",
  },
];

export function LandingPage({ inspirationRecipes }: LandingPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedRecipe, setSelectedRecipe] = useState<InspirationRecipe | null>(null);
  const [favoritedIds, setFavoritedIds] = useState<Set<number>>(new Set());
  const [mascotMessage, setMascotMessage] = useState<string>(
    "Hi! I'm Chef Pip! Tell me what's in your kitchen and let's cook something delicious!",
  );
  const [mascotMood, setMascotMood] = useState<MascotMood>("wave");
  const [selectedDietPreviewTags, setSelectedDietPreviewTags] = useState<string[]>([
    "Vegetarian",
    "High-protein",
    "Gluten-free",
  ]);

  function toggleDietPreviewTag(tag: string) {
    setSelectedDietPreviewTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  async function toggleCardFavorite(e: React.MouseEvent, recipe: InspirationRecipe) {
    e.stopPropagation();
    if (recipe.id == null) return;
    const isFav = favoritedIds.has(recipe.id);
    setFavoritedIds((prev) => {
      const next = new Set(prev);
      if (isFav) next.delete(recipe.id!);
      else next.add(recipe.id!);
      return next;
    });
    setMascotMood("excited");
    setMascotMessage(
      isFav
        ? `Removed ${recipe.displayTitle} from favorites.`
        : `Yay! Saved ${recipe.displayTitle} to your Favorites!`,
    );
    try {
      await api("/api/favorites", {
        method: "POST",
        body: JSON.stringify({
          recipeId: recipe.id,
          action: isFav ? "unfavorite" : "favorite",
        }),
      });
    } catch {
      // Non-blocking for guest browsing
    }
  }

  function handleModalFavoriteToggle(recipeId: number) {
    setFavoritedIds((prev) => {
      const next = new Set(prev);
      if (next.has(recipeId)) next.delete(recipeId);
      else next.add(recipeId);
      return next;
    });
  }

  const fadeUp = prefersReducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 22 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: "-60px" },
        transition: { duration: 0.45, ease: "easeOut" as const },
      };

  return (
    <div className="overflow-x-hidden">
      {/* 2 & 3. HERO SECTION + HERO FOOD ILLUSTRATION / VISUAL */}
      <section className="relative overflow-hidden pt-6 pb-12 sm:pt-10 sm:pb-16 lg:pt-14 lg:pb-20">
        {/* Soft organic ambient blobs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-[#FFE1CF]/55 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-16 -right-24 h-80 w-80 rounded-full bg-[#DDEBDD]/65 blur-3xl"
        />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12">
            {/* Hero Copy */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-[#F3D2BC] bg-[#FFFCF7] px-3.5 py-1.5 text-xs font-bold text-[#F06424] shadow-sm">
                <Sparkles className="h-3.5 w-3.5" />
                AI-Powered Kitchen Companion · Zero Waste · Personalized
              </div>

              <h1 className="mt-5 text-4xl leading-[1.1] font-extrabold tracking-tight text-[#30231D] sm:text-5xl lg:text-[3.35rem]">
                Your Ingredients. Your Choices.{" "}
                <span className="text-[#F06424]">Your Next Delicious Meal.</span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#76675D] sm:text-lg">
                Turn everyday ingredients into delicious meals with AI. Discover personalized
                recipes, reduce food waste, customize your meals and make smarter decisions in
                your kitchen.
              </p>

              {/* Two Primary Actions */}
              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link href="/pantry">
                  <Button size="lg" className="h-13 px-7 text-base">
                    <UtensilsCrossed className="h-4 w-4" />
                    Start Cooking
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link href="/recipes">
                  <Button size="lg" variant="outline" className="h-13 px-7 text-base">
                    Explore Recipes
                  </Button>
                </Link>
              </div>

              {/* Quick secondary shortcut pills */}
              <div className="mt-5 flex flex-wrap items-center gap-3 text-xs font-semibold text-[#76675D]">
                <Link
                  href="/scanner"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFCF7] px-3 py-1.5 ring-1 ring-[#EFE3D5] transition hover:ring-[#F47B43]"
                >
                  <Camera className="h-3.5 w-3.5 text-[#F06424]" /> Scan Fridge Photo
                </Link>
                <Link
                  href="/diet"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFCF7] px-3 py-1.5 ring-1 ring-[#EFE3D5] transition hover:ring-[#F47B43]"
                >
                  <Salad className="h-3.5 w-3.5 text-[#275334]" /> Personalize Diet Goals
                </Link>
              </div>

              {/* Cute Waving Mascot Greeting */}
              <div className="mt-8">
                <ChefPipMascot
                  size="md"
                  mood={mascotMood}
                  message={mascotMessage}
                />
              </div>
            </motion.div>

            {/* Hero Visual Showcase with Floating Ingredients */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.1 }}
              className="relative mx-auto w-full max-w-xl lg:max-w-none"
            >
              <FloatingIngredients />

              <div className="relative overflow-hidden rounded-[2.25rem] border-4 border-[#FFFCF7] bg-[#FFFCF7] shadow-[0_24px_60px_rgba(48,35,29,0.12)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/hero-kitchen.jpg"
                  alt="Warm kitchen pot surrounded by fresh tomatoes, herbs, eggs, avocado, and artisan bread"
                  className="h-[340px] w-full object-cover sm:h-[420px]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#30231D]/70 via-transparent to-transparent" />

                {/* Top Floating Pill */}
                <div className="absolute top-4 left-4 flex flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFCF7]/95 px-3 py-1 text-xs font-bold text-[#234B30] shadow-md">
                    <Leaf className="h-3.5 w-3.5 text-[#2F7A46]" /> Zero-Waste Smart Kitchen
                  </span>
                </div>

                {/* Bottom Overlay Live Intelligence Card */}
                <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/30 bg-[#FFFCF7]/95 p-4 backdrop-blur-md shadow-lg">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#F06424]">
                        SmartKitchen Decision Engine
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[#30231D]">
                        Pantry Scan → Match Score → Diet Check → Cook!
                      </p>
                    </div>
                    <Badge variant="success">Ready in 15 min</Badge>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {["🍅 Fresh Tomatoes", "🥑 Avocado", "🌿 Sweet Basil", "🥚 Farm Eggs", "🧀 Cheese"].map(
                      (chip) => (
                        <span
                          key={chip}
                          className="rounded-2xl bg-[#FFF8F0] px-2.5 py-1 text-[11px] font-semibold text-[#30231D] ring-1 ring-[#EFE3D5]"
                        >
                          {chip}
                        </span>
                      ),
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 4. QUICK CAPABILITY HIGHLIGHTS */}
      <section aria-label="Quick capability highlights" className="py-4">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-3 rounded-3xl border border-[#EFE3D5] bg-[#FFFCF7] p-4 shadow-[0_10px_30px_rgba(48,35,29,0.04)] sm:grid-cols-2 lg:grid-cols-5">
            {QUICK_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center gap-3 rounded-2xl bg-[#FFF8F0]/80 px-3.5 py-3"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFE1CF] text-[#F06424]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#30231D]">{item.label}</p>
                    <p className="truncate text-xs text-[#76675D]">{item.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. "EVERYTHING YOUR KITCHEN NEEDS, ALL IN ONE PLACE" FEATURE SHOWCASE */}
      <section id="features" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="mx-auto max-w-3xl text-center">
            <Badge variant="warning" className="mb-3">
              Complete Kitchen Intelligence
            </Badge>
            <h2 className="text-3xl font-extrabold tracking-tight text-[#30231D] sm:text-4xl">
              Everything Your Kitchen Needs, All in One Place
            </h2>
            <p className="mt-3 text-base text-[#76675D]">
              Every capability below is powered by SmartKitchen AI&apos;s real pantry database,
              deterministic matching engine, vision recognition service, and diet validator.
            </p>
          </motion.div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map((cap, index) => {
              const Icon = cap.icon;
              const iconBg =
                cap.accent === "sage"
                  ? "bg-[#DDEBDD] text-[#234B30]"
                  : cap.accent === "peach"
                    ? "bg-[#FFE1CF] text-[#C84B14]"
                    : "bg-[#F47B43] text-white";

              return (
                <motion.article
                  key={cap.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.4, delay: (index % 4) * 0.06 }}
                  whileHover={prefersReducedMotion ? undefined : { y: -5 }}
                  onMouseEnter={() => {
                    setMascotMood("happy");
                    setMascotMessage(cap.mascotReaction);
                  }}
                  className="group flex flex-col justify-between rounded-3xl border border-[#EFE3D5] bg-[#FFFCF7] p-6 shadow-[0_10px_28px_rgba(48,35,29,0.04)] transition-shadow hover:border-[#F47B43]/45 hover:shadow-[0_18px_40px_rgba(244,123,67,0.11)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <motion.div
                        whileHover={prefersReducedMotion ? undefined : { rotate: [0, -8, 8, 0] }}
                        transition={{ duration: 0.4 }}
                        className={`flex h-12 w-12 items-center justify-center rounded-2xl shadow-sm ${iconBg}`}
                      >
                        <Icon className="h-5 w-5" />
                      </motion.div>
                      <span className="rounded-full bg-[#FFF8F0] px-2.5 py-1 text-[11px] font-bold text-[#76675D] ring-1 ring-[#EFE3D5]">
                        {cap.code}
                      </span>
                    </div>

                    <h3 className="mt-4 text-lg font-bold text-[#30231D] group-hover:text-[#F06424]">
                      {cap.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#76675D]">
                      {cap.summary}
                    </p>

                    <ul className="mt-4 space-y-2 border-t border-[#F3E8DC] pt-3.5 text-xs text-[#30231D]">
                      {cap.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F47B43]" />
                          <span className="leading-snug">{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2 pt-2">
                    <Link
                      href={cap.href}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F06424] transition group-hover:translate-x-0.5"
                    >
                      {cap.cta} <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    {cap.secondaryHref && (
                      <Link
                        href={cap.secondaryHref}
                        className="ml-auto rounded-2xl bg-[#FFF8F0] px-2.5 py-1 text-[11px] font-semibold text-[#76675D] ring-1 ring-[#EFE3D5] hover:text-[#30231D]"
                      >
                        {cap.secondaryCta}
                      </Link>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. "NEED SOME INSPIRATION?" RECIPE PREVIEW SECTION */}
      <section
        id="inspiration"
        className="scroll-mt-20 border-y border-[#EFE3D5] bg-gradient-to-b from-[#FFFCF7] to-[#FFF8F0] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            {...fadeUp}
            className="flex flex-wrap items-end justify-between gap-4"
          >
            <div>
              <Badge variant="info" className="mb-2.5">
                Curated Kitchen Ideas
              </Badge>
              <h2 className="text-3xl font-extrabold tracking-tight text-[#30231D] sm:text-4xl">
                Need Some Inspiration?
              </h2>
              <p className="mt-2 text-base text-[#76675D]">
                Here are a few delicious ideas to get you started.
              </p>
            </div>
            <Link href="/recipes">
              <Button variant="outline">
                Browse All 49+ Recipes <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </motion.div>

          {/* Horizontal snap carousel on mobile, 3-column grid on desktop */}
          <div className="no-scrollbar -mx-4 mt-9 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
            {inspirationRecipes.map((recipe, idx) => {
              const isFav = recipe.id != null && favoritedIds.has(recipe.id);
              return (
                <motion.article
                  key={`${recipe.displayTitle}-${idx}`}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.4, delay: (idx % 3) * 0.07 }}
                  whileHover={prefersReducedMotion ? undefined : { y: -6 }}
                  onClick={() => setSelectedRecipe(recipe)}
                  className="group flex w-[84vw] max-w-[340px] shrink-0 cursor-pointer snap-center flex-col overflow-hidden rounded-3xl border border-[#EFE3D5] bg-[#FFFCF7] shadow-[0_12px_32px_rgba(48,35,29,0.06)] transition-shadow hover:shadow-[0_20px_46px_rgba(244,123,67,0.14)] sm:w-auto sm:max-w-none"
                >
                  <div className="relative h-52 w-full overflow-hidden bg-[#FFE1CF]/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={recipe.image}
                      alt={recipe.displayTitle}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      onError={onRecipeImageError}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#30231D]/45 via-transparent to-transparent" />

                    {/* Top badges */}
                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-[#FFFCF7]/95 px-2.5 py-1 text-[11px] font-bold text-[#30231D] shadow-sm">
                        {titleCase(recipe.difficulty)}
                      </span>
                      {recipe.isSamplePreview && (
                        <span className="rounded-full bg-[#FFE1CF]/95 px-2.5 py-1 text-[11px] font-bold text-[#8E3C15] shadow-sm">
                          Sample Preview
                        </span>
                      )}
                    </div>

                    {/* Favorite micro-interaction button */}
                    {recipe.id != null && (
                      <motion.button
                        type="button"
                        whileTap={prefersReducedMotion ? undefined : { scale: 1.3 }}
                        onClick={(e) => void toggleCardFavorite(e, recipe)}
                        aria-label={
                          isFav
                            ? `Remove ${recipe.displayTitle} from favorites`
                            : `Save ${recipe.displayTitle} to favorites`
                        }
                        className="absolute top-3 right-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#FFFCF7]/95 text-[#30231D] shadow-sm transition hover:bg-ivory"
                      >
                        <Heart
                          className={`h-4 w-4 transition ${
                            isFav ? "fill-[#F06424] text-[#F06424]" : "text-[#30231D]"
                          }`}
                        />
                      </motion.button>
                    )}

                    {/* Bottom time & calorie chip */}
                    <div className="absolute right-3 bottom-3 left-3 flex items-center justify-between text-xs font-semibold text-white">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#30231D]/75 px-2.5 py-1 backdrop-blur-sm">
                        <Clock className="h-3.5 w-3.5 text-[#FFE1CF]" /> {recipe.totalTime} min
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#30231D]/75 px-2.5 py-1 backdrop-blur-sm">
                        <Flame className="h-3.5 w-3.5 text-[#F47B43]" />{" "}
                        {recipe.nutrition.calories} kcal
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <h3 className="text-lg font-bold text-[#30231D] transition-colors group-hover:text-[#F06424]">
                        {recipe.displayTitle}
                      </h3>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#76675D]">
                        {recipe.description}
                      </p>

                      <div className="mt-3.5 flex flex-wrap gap-1.5">
                        {recipe.dietaryTags.slice(0, 3).map((tag) => (
                          <Badge key={tag} variant="success" className="text-[11px]">
                            {titleCase(tag)}
                          </Badge>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-[#F3E8DC] pt-3.5">
                      <span className="text-xs font-medium text-[#76675D]">
                        {recipe.ingredients.length} ingredients · {recipe.servings} servings
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#F06424] group-hover:translate-x-0.5 transition-transform">
                        View Recipe <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. HOW SMARTKITCHEN AI WORKS */}
      <section id="how-it-works" className="scroll-mt-20 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
            <Badge variant="warning" className="mb-3">
              Simple 3-Step Flow
            </Badge>
            <h2 className="text-3xl font-extrabold tracking-tight text-[#30231D] sm:text-4xl">
              How SmartKitchen AI Works
            </h2>
            <p className="mt-3 text-base text-[#76675D]">
              From scattered fridge items to a hot, customized meal in three effortless steps.
            </p>
          </motion.div>

          <div className="relative mt-12 grid gap-6 md:grid-cols-3">
            {/* Subtle desktop connector line */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-14 right-[16%] left-[16%] hidden h-0.5 border-t-2 border-dashed border-[#E8CDB8] md:block"
            />

            {HOW_IT_WORKS_STEPS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.step}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.45, delay: idx * 0.1 }}
                  whileHover={prefersReducedMotion ? undefined : { y: -4 }}
                  className="relative z-10 flex flex-col justify-between rounded-3xl border border-[#EFE3D5] bg-[#FFFCF7] p-7 shadow-[0_12px_32px_rgba(48,35,29,0.05)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F47B43] to-[#F06424] text-white shadow-[0_10px_22px_rgba(240,100,36,0.28)]">
                        <Icon className="h-6 w-6" />
                      </div>
                      <Badge variant="default">{item.badge}</Badge>
                    </div>
                    <p className="mt-5 text-xs font-extrabold tracking-widest text-[#F06424]">
                      {item.step}
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-[#30231D]">{item.title}</h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#76675D]">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-6 pt-2">
                    <Link href={item.href}>
                      <Button variant="warm" size="sm">
                        {item.cta} <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. FOOD WASTE REDUCTION AND SMART PANTRY SHOWCASE */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            {...fadeUp}
            className="overflow-hidden rounded-[2.25rem] border border-[#CFE2CF] bg-gradient-to-br from-[#DDEBDD]/75 via-[#F4F9F4] to-[#FFFCF7] p-6 sm:p-10 lg:p-12"
          >
            <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
              <div>
                <Badge variant="success" className="bg-[#FFFCF7] text-[#234B30]">
                  <Leaf className="mr-1 h-3.5 w-3.5" /> Sustainability & Smart Pantry
                </Badge>
                <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-[#30231D] sm:text-4xl">
                  Cook What&apos;s Fresh Before It Goes to Waste
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#52463E]">
                  SmartKitchen AI tracks optional ingredient expiry dates in your pantry and
                  applies a deterministic <strong>Waste Reduction Score</strong> boost so
                  ingredients nearing expiration rise to the top of your recipe recommendations.
                </p>

                <ul className="mt-6 space-y-3 text-sm text-[#30231D]">
                  {[
                    "Automatic alerts for produce & dairy expiring within 3 days",
                    "Contextual ingredient substitutions when you're missing one item (e.g., Yogurt or Oat Milk instead of Milk)",
                    "Quantity-aware matching distinguishes full, partial, and missing ingredients",
                    "Smart shopping list adds only missing gaps — never what you already have",
                  ].map((point) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#27673B]" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-7 flex flex-wrap gap-3">
                  <Link href="/pantry">
                    <Button>
                      <Refrigerator className="h-4 w-4" /> Organize My Pantry
                    </Button>
                  </Link>
                  <Link href="/shopping-list">
                    <Button variant="outline">
                      <ListChecks className="h-4 w-4" /> Smart Shopping List
                    </Button>
                  </Link>
                </div>
              </div>

              {/* Visual Smart Pantry & Substitution Card */}
              <div className="space-y-3.5 rounded-3xl border border-[#CFE2CF] bg-[#FFFCF7] p-5 shadow-[0_16px_40px_rgba(35,75,48,0.08)] sm:p-6">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-[#30231D]">
                    Use-Soon Pantry Priority
                  </p>
                  <Badge variant="success">Waste Score Boost Active</Badge>
                </div>

                {[
                  {
                    emoji: "🥬",
                    name: "Baby Spinach",
                    qty: "100 g",
                    status: "Expires in 2 days",
                    match: "Boosts Spinach Egg Scramble & Oats Chilla",
                    urgent: true,
                  },
                  {
                    emoji: "🍅",
                    name: "Ripe Tomatoes",
                    qty: "3 count",
                    status: "Expires in 3 days",
                    match: "Boosts Creamy Tomato Pasta & Shakshuka",
                    urgent: true,
                  },
                  {
                    emoji: "🧀",
                    name: "Cheddar Cheese",
                    qty: "100 g",
                    status: "Fresh in fridge",
                    match: "Ready for Omelettes, Melts & Wraps",
                    urgent: false,
                  },
                ].map((row) => (
                  <div
                    key={row.name}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-[#EFE3D5] bg-[#FFF8F0] p-3.5"
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-2xl">{row.emoji}</span>
                      <div>
                        <p className="text-sm font-bold text-[#30231D]">
                          {row.name}{" "}
                          <span className="text-xs font-normal text-[#76675D]">
                            · {row.qty}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-[#76675D]">{row.match}</p>
                      </div>
                    </div>
                    <Badge variant={row.urgent ? "warning" : "success"}>
                      {row.status}
                    </Badge>
                  </div>
                ))}

                <div className="flex items-center gap-3 rounded-2xl bg-[#DDEBDD]/65 p-3.5 text-xs font-medium text-[#234B30]">
                  <Replace className="h-4 w-4 shrink-0 text-[#234B30]" />
                  <span>
                    <strong>No extra store trip:</strong> Missing buttermilk for pancakes?
                    SmartKitchen suggests Yogurt + Water (90% contextual match) from your fridge!
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 9. PERSONALIZED DIETARY AND NUTRITION SECTION */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_1fr]">
            <motion.div {...fadeUp}>
              <Badge variant="warning" className="mb-3">
                Personalized Diet & Macro Engine
              </Badge>
              <h2 className="text-3xl font-extrabold tracking-tight text-[#30231D] sm:text-4xl">
                Meals Crafted Around Your Diet, Goals & Allergies
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#76675D]">
                Combine multiple compatible dietary patterns and fitness goals. Strict dietary
                rules and declared allergens act as <strong>mandatory hard constraints</strong>{" "}
                across both database matching and AI recipe generation.
              </p>

              {/* Interactive Combinable Diet Chips */}
              <div className="mt-6">
                <p className="text-xs font-bold uppercase tracking-wider text-[#76675D]">
                  Tap to preview combinable preferences:
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {DIET_SHOWCASE_TAGS.map((tag) => {
                    const active = selectedDietPreviewTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleDietPreviewTag(tag)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                          active
                            ? "bg-[#F47B43] text-white shadow-sm"
                            : "border border-[#E8D8C8] bg-[#FFFCF7] text-[#30231D] hover:bg-[#FFE1CF]/45"
                        }`}
                      >
                        {active && <CheckCircle2 className="h-3.5 w-3.5" />}
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs font-medium text-[#76675D]">
                  Active combination:{" "}
                  <strong className="text-[#30231D]">
                    {selectedDietPreviewTags.length > 0
                      ? selectedDietPreviewTags.join(" + ")
                      : "No restrictions"}
                  </strong>
                </p>
              </div>

              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/diet">
                  <Button size="lg">
                    <Salad className="h-4 w-4" /> Set My Diet Profile
                  </Button>
                </Link>
                <Link href="/profile">
                  <Button size="lg" variant="outline">
                    Configure Allergies & Dislikes
                  </Button>
                </Link>
              </div>
            </motion.div>

            {/* Nutritional Insights Showcase Card */}
            <motion.div
              {...fadeUp}
              className="rounded-[2rem] border border-[#EFE3D5] bg-[#FFFCF7] p-6 shadow-[0_18px_44px_rgba(48,35,29,0.06)] sm:p-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#F06424]">
                    Nutritional Transparency
                  </p>
                  <h3 className="mt-1 text-xl font-bold text-[#30231D]">
                    6-Macro Breakdown on Every Recipe
                  </h3>
                </div>
                <Badge variant="success">Goal-Aware Ranking</Badge>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  { name: "Calories", sample: "300 kcal", badge: "Verified", tone: "bg-[#FFF1E6]" },
                  { name: "Protein", sample: "22 g", badge: "High-Protein", tone: "bg-[#DDEBDD]/70" },
                  { name: "Carbohydrates", sample: "18 g", badge: "Low-Carb Fit", tone: "bg-[#FFF8F0]" },
                  { name: "Fat", sample: "14 g", badge: "Balanced", tone: "bg-[#FFF8F0]" },
                  { name: "Fiber", sample: "~6.5 g", badge: "Estimated", tone: "bg-[#F5ECE2]" },
                  { name: "Sugar", sample: "~2.4 g", badge: "Estimated", tone: "bg-[#F5ECE2]" },
                ].map((m) => (
                  <div
                    key={m.name}
                    className={`rounded-2xl border border-[#EFE3D5] p-3.5 ${m.tone}`}
                  >
                    <p className="text-xs font-semibold text-[#76675D]">{m.name}</p>
                    <p className="mt-1 text-xl font-extrabold text-[#30231D]">{m.sample}</p>
                    <span className="mt-1 inline-block text-[10px] font-bold uppercase tracking-wide text-[#76675D]">
                      {m.badge}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[#EFE3D5] bg-[#FFF8F0] p-4 text-xs leading-relaxed text-[#5C4D43]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#F06424]" />
                <div>
                  <strong className="text-[#30231D]">Honest Data & Allergy Safety:</strong>{" "}
                  Declared allergens and disliked foods are strictly excluded before scoring,
                  and estimated fiber/sugar values are always clearly marked (~) rather than
                  claimed as lab-measured medical figures.
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 10. FINAL CALL-TO-ACTION SECTION */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            {...fadeUp}
            className="relative overflow-hidden rounded-[2.5rem] border border-[#F3C8AE] bg-gradient-to-br from-[#FFE1CF] via-[#FFF3E8] to-[#FFFCF7] p-8 shadow-[0_22px_55px_rgba(240,100,36,0.12)] sm:p-12"
          >
            <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_0.8fr]">
              <div>
                <h2 className="text-3xl font-extrabold tracking-tight text-[#30231D] sm:text-4xl">
                  Ready to Turn What You Have Into Tonight&apos;s Best Meal?
                </h2>
                <p className="mt-3 max-w-xl text-base leading-relaxed text-[#5C4D43]">
                  Add a few ingredients from your kitchen, snap a quick fridge photo, or explore
                  dozens of nutritious, customizable recipes right away.
                </p>
                <div className="mt-7 flex flex-wrap gap-3.5">
                  <Link href="/pantry">
                    <Button size="lg" className="h-13 px-7 text-base">
                      <ChefHat className="h-4 w-4" /> Start Cooking
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Link href="/recipes">
                    <Button size="lg" variant="secondary" className="h-13 px-7 text-base">
                      Explore Recipes
                    </Button>
                  </Link>
                </div>
              </div>

              <div className="flex justify-center lg:justify-end">
                <ChefPipMascot
                  size="lg"
                  mood="excited"
                  bubblePosition="top"
                  message="My pot is warmed up! Let's make something tasty together!"
                />
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 11. FOOTER */}
      <footer className="border-t border-[#EFE3D5] bg-[#FFFCF7] py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <BrandLogo />
              <p className="mt-3 text-xs leading-relaxed text-[#76675D]">
                Intelligent recipe generation, fridge vision recognition, explainable pantry
                optimization, and personalized diet recommendations.
              </p>
            </div>

            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#30231D]">
                Cook & Discover
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-[#76675D]">
                <li>
                  <Link href="/pantry" className="hover:text-[#F06424]">
                    Start Cooking (My Pantry)
                  </Link>
                </li>
                <li>
                  <Link href="/recipes" className="hover:text-[#F06424]">
                    Explore Recipes
                  </Link>
                </li>
                <li>
                  <Link href="/scanner" className="hover:text-[#F06424]">
                    AI Fridge Scanner
                  </Link>
                </li>
                <li>
                  <Link href="/generate" className="hover:text-[#F06424]">
                    AI Recipe Generator
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#30231D]">
                Personalize & Plan
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-[#76675D]">
                <li>
                  <Link href="/diet" className="hover:text-[#F06424]">
                    Diet & Nutrition Goals
                  </Link>
                </li>
                <li>
                  <Link href="/shopping-list" className="hover:text-[#F06424]">
                    Smart Shopping List
                  </Link>
                </li>
                <li>
                  <Link href="/favorites" className="hover:text-[#F06424]">
                    Saved Favorites
                  </Link>
                </li>
                <li>
                  <Link href="/profile" className="hover:text-[#F06424]">
                    Chef Profile & Allergies
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#30231D]">
                Quick Jump
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-[#76675D]">
                <li>
                  <Link href="/#features" className="hover:text-[#F06424]">
                    Platform Capabilities
                  </Link>
                </li>
                <li>
                  <Link href="/#inspiration" className="hover:text-[#F06424]">
                    Recipe Inspiration
                  </Link>
                </li>
                <li>
                  <Link href="/#how-it-works" className="hover:text-[#F06424]">
                    How It Works
                  </Link>
                </li>
                <li>
                  <Link href="/dashboard" className="hover:text-[#F06424]">
                    Kitchen Dashboard
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[#EFE3D5] pt-6 text-xs text-[#76675D]">
            <p>© {new Date().getFullYear()} SmartKitchen AI. Crafted for smarter, zero-waste home cooking.</p>
            <p>AI Vision · Deterministic Matching · Personalized Nutrition</p>
          </div>
        </div>
      </footer>

      {/* Interactive Recipe Preview Modal */}
      <RecipeDetailModal
        recipe={selectedRecipe}
        onClose={() => setSelectedRecipe(null)}
        isFavorited={
          selectedRecipe?.id != null ? favoritedIds.has(selectedRecipe.id) : false
        }
        onToggleFavorite={handleModalFavoriteToggle}
      />

      {/* Chef Pip 2.0 Personalized Onboarding Popup (non-intrusive overlay on existing homepage) */}
      <ChefPipOnboarding autoPrompt />
    </div>
  );
}

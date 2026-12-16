import { describe, expect, it } from "vitest";
import { buildCookingInstructions } from "../src/lib/recipes/instruction-builder";
import { validateRecipeIntegrity } from "../src/lib/recipes/validation";

function buildAndValidate(
  name: string,
  ingredients: Array<{ name: string; canonicalName: string; quantity: number; unit: string; optional?: boolean }>,
) {
  const built = buildCookingInstructions({
    name,
    description: "Test recipe",
    cuisine: "indian",
    mealType: "dinner",
    difficulty: "easy",
    preparationTime: 10,
    cookingTime: 20,
    servings: 2,
    equipment: ["stove"],
    ingredients: ingredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit })),
  });
  const instructions = built.steps.map(
    (s, idx) =>
      `Step ${idx + 1} — ${s.title}: ${s.action}${s.heat ? ` Heat: ${s.heat}.` : ""}${
        s.time ? ` Time: ${s.time}.` : ""
      }${s.visualCue ? ` Look for: ${s.visualCue}.` : ""}${s.tip ? ` Tip: ${s.tip}.` : ""}`,
  );
  const validation = validateRecipeIntegrity({
    name,
    description: "Test recipe",
    cuisine: "indian",
    mealType: "dinner",
    totalTime: 30,
    servings: 2,
    dietaryTags: ["vegetarian"],
    allergens: [],
    equipment: ["stove"],
    ingredients,
    instructions,
    nutrition: null,
  });
  return { built, instructions, validation };
}

describe("recipe instruction builder", () => {
  it("generates dish-specific steps for a spinach & egg curry with no chicken leakage", () => {
    const { built, validation } = buildAndValidate("Spinach & Egg Curry", [
      { name: "spinach", canonicalName: "spinach", quantity: 250, unit: "g" },
      { name: "egg", canonicalName: "egg", quantity: 4, unit: "count" },
      { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
      { name: "tomato", canonicalName: "tomato", quantity: 1, unit: "count" },
    ]);
    expect(built.steps.length).toBeGreaterThanOrEqual(4);
    const all = built.steps.map((s) => `${s.title} ${s.action}`).join(" ");
    // Must NOT contain any chicken/meat reference
    expect(all.toLowerCase()).not.toContain("chicken");
    expect(all.toLowerCase()).not.toContain("beef");
    expect(all.toLowerCase()).not.toContain("mutton");
    // Must mention main ingredients
    expect(all.toLowerCase()).toContain("spinach");
    expect(all.toLowerCase()).toContain("egg");
    expect(all.toLowerCase()).toContain("tomato");
    expect(validation.valid).toBe(true);
  });

  it("generates biryani-specific steps with rice prep, masala, layering and dum", () => {
    const { built } = buildAndValidate("Hyderabadi Chicken Biryani", [
      { name: "rice", canonicalName: "rice", quantity: 2, unit: "cup" },
      { name: "chicken", canonicalName: "chicken", quantity: 500, unit: "g" },
      { name: "onion", canonicalName: "onion", quantity: 2, unit: "count" },
      { name: "tomato", canonicalName: "tomato", quantity: 2, unit: "count" },
    ]);
    const all = built.steps.map((s) => `${s.title} ${s.action}`).join(" ").toLowerCase();
    expect(all).toContain("rice");
    expect(all).toContain("masala");
    expect(all).toContain("layer");
    expect(all).toContain("chicken");
  });

  it("generates dosa-specific steps with batter, pan heat, spreading and crisping", () => {
    const { built } = buildAndValidate("Masala Dosa", [
      { name: "rice", canonicalName: "rice", quantity: 1, unit: "cup" },
      { name: "potato", canonicalName: "potato", quantity: 2, unit: "count" },
      { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
      { name: "oil", canonicalName: "oil", quantity: 2, unit: "tbsp" },
    ]);
    const all = built.steps.map((s) => `${s.title} ${s.action}`).join(" ").toLowerCase();
    expect(all).toContain("batter");
    expect(all).toContain("dosa");
    expect(all).toContain("crisp");
    expect(built.steps.length).toBeGreaterThanOrEqual(4);
  });

  it("generates paneer butter masala steps with gravy and paneer handling", () => {
    const { built } = buildAndValidate("Paneer Butter Masala", [
      { name: "paneer", canonicalName: "paneer", quantity: 200, unit: "g" },
      { name: "tomato", canonicalName: "tomato", quantity: 3, unit: "count" },
      { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
      { name: "butter", canonicalName: "butter", quantity: 2, unit: "tbsp" },
    ]);
    const all = built.steps.map((s) => `${s.title} ${s.action}`).join(" ").toLowerCase();
    expect(all).toContain("paneer");
    expect(all).toContain("gravy");
    expect(all).toContain("butter");
  });

  it("generates vegetable pulao with rice washing, veg prep, tempering, cooking", () => {
    const { built } = buildAndValidate("Vegetable Pulao", [
      { name: "rice", canonicalName: "rice", quantity: 1.5, unit: "cup" },
      { name: "carrot", canonicalName: "carrot", quantity: 1, unit: "count" },
      { name: "peas", canonicalName: "peas", quantity: 0.5, unit: "cup" },
      { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
    ]);
    const all = built.steps.map((s) => `${s.title} ${s.action}`).join(" ").toLowerCase();
    expect(all).toContain("rice");
    expect(all).toContain("wash");
    expect(all).toContain("temper");
    expect(all).toContain("carrot");
    expect(all).toContain("peas");
  });

  it("produces recipes that pass integrity validation and stay sequential", () => {
    const { built, instructions, validation } = buildAndValidate("Chole Masala", [
      { name: "chickpea", canonicalName: "chickpea", quantity: 2, unit: "cup" },
      { name: "tomato", canonicalName: "tomato", quantity: 3, unit: "count" },
      { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
      { name: "garlic", canonicalName: "garlic", quantity: 3, unit: "clove" },
    ]);
    expect(validation.valid).toBe(true);
    expect(instructions.length).toBeGreaterThanOrEqual(4);
    // Each step is numbered sequentially
    for (let i = 0; i < instructions.length; i++) {
      expect(instructions[i]).toContain(`Step ${i + 1}`);
    }
    // Each step has meaningful content
    for (const s of built.steps) {
      expect(s.action.length).toBeGreaterThan(20);
      expect(s.heat || s.time).toBeTruthy();
    }
  });

  it("keeps the 4-15 step depth guideline", () => {
    const { built } = buildAndValidate("Egg Bhurji", [
      { name: "egg", canonicalName: "egg", quantity: 4, unit: "count" },
      { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
      { name: "tomato", canonicalName: "tomato", quantity: 1, unit: "count" },
    ]);
    expect(built.steps.length).toBeGreaterThanOrEqual(4);
    expect(built.steps.length).toBeLessThanOrEqual(15);
  });
});

describe("recipe integrity validation", () => {
  it("detects unexpected chicken instructions in a spinach & egg recipe", () => {
    const validation = validateRecipeIntegrity({
      name: "Spinach & Egg Curry",
      description: "Curry with spinach and eggs",
      cuisine: "indian",
      mealType: "dinner",
      totalTime: 30,
      servings: 2,
      dietaryTags: ["vegetarian", "eggetarian"],
      allergens: ["egg"],
      equipment: ["stove"],
      ingredients: [
        { name: "spinach", canonicalName: "spinach", quantity: 250, unit: "g" },
        { name: "egg", canonicalName: "egg", quantity: 4, unit: "count" },
      ],
      instructions: [
        "Boil eggs and peel them.",
        "Sauté onions and garlic, then simmer chicken in the spice masala until rich.",
        "Serve hot.",
      ],
      nutrition: null,
    });
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).toContain("unexpected_instruction_ingredient");
    expect(validation.valid).toBe(false);
  });

  it("flags missing main ingredients in the instructions", () => {
    const validation = validateRecipeIntegrity({
      name: "Tomato Pasta",
      description: "Pasta",
      cuisine: "italian",
      mealType: "dinner",
      totalTime: 25,
      servings: 2,
      dietaryTags: ["vegetarian"],
      allergens: ["gluten"],
      equipment: ["stove"],
      ingredients: [
        { name: "pasta", canonicalName: "pasta", quantity: 180, unit: "g" },
        { name: "tomato", canonicalName: "tomato", quantity: 3, unit: "count" },
        { name: "olive oil", canonicalName: "olive oil", quantity: 1, unit: "tbsp" },
      ],
      instructions: ["Boil the noodles.", "Serve."],
      nutrition: null,
    });
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).toContain("missing_instruction_ingredient");
  });

  it("does not reject optional garnish/seasoning", () => {
    const validation = validateRecipeIntegrity({
      name: "Tomato Pasta",
      description: "Pasta",
      cuisine: "italian",
      mealType: "dinner",
      totalTime: 25,
      servings: 2,
      dietaryTags: ["vegetarian"],
      allergens: ["gluten"],
      equipment: ["stove"],
      ingredients: [
        { name: "pasta", canonicalName: "pasta", quantity: 180, unit: "g" },
        { name: "tomato", canonicalName: "tomato", quantity: 3, unit: "count" },
        { name: "basil", canonicalName: "basil", quantity: 1, unit: "tbsp", optional: true },
        { name: "salt", canonicalName: "salt", quantity: 1, unit: "tsp", optional: true },
      ],
      instructions: [
        "Boil the pasta in salted water.",
        "Toss pasta with tomato sauce.",
        "Serve with optional basil garnish.",
      ],
      nutrition: null,
    });
    // Optional basil and salt need not be named; pasta and tomato are covered.
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).not.toContain("missing_instruction_ingredient");
  });

  it("flags dietary violations when instructions reference disallowed protein", () => {
    const validation = validateRecipeIntegrity({
      name: "Vegetable Biryani",
      description: "Biryani",
      cuisine: "indian",
      mealType: "dinner",
      totalTime: 45,
      servings: 2,
      dietaryTags: ["vegetarian", "vegan"],
      allergens: [],
      equipment: ["stove"],
      ingredients: [
        { name: "rice", canonicalName: "rice", quantity: 2, unit: "cup" },
        { name: "carrot", canonicalName: "carrot", quantity: 1, unit: "count" },
      ],
      instructions: [
        "Cook the rice until fluffy.",
        "Simmer beef until tender.",
        "Layer and serve.",
      ],
      nutrition: null,
    });
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).toContain("dietary_violation");
  });

  it("flags implausible ingredient quantities", () => {
    const validation = validateRecipeIntegrity({
      name: "Simple Dish",
      description: "Simple",
      cuisine: "american",
      mealType: "dinner",
      totalTime: 25,
      servings: 2,
      dietaryTags: ["vegetarian"],
      allergens: [],
      equipment: ["stove"],
      ingredients: [
        { name: "tomato", canonicalName: "tomato", quantity: 0, unit: "count" },
        { name: "pasta", canonicalName: "pasta", quantity: 99999, unit: "g" },
      ],
      instructions: ["Cook the tomato and pasta."],
      nutrition: null,
    });
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).toContain("implausible_quantity");
  });

  it("does not flag harmless multi-ingredient recipes as contradictory", () => {
    // Paneer + rice + blending tomatoes in one recipe is not a contradiction.
    const validation = validateRecipeIntegrity({
      name: "Palak Paneer",
      description: "Palak Paneer",
      cuisine: "indian",
      mealType: "dinner",
      totalTime: 35,
      servings: 2,
      dietaryTags: ["vegetarian"],
      allergens: ["dairy"],
      equipment: ["stove"],
      ingredients: [
        { name: "spinach", canonicalName: "spinach", quantity: 250, unit: "g" },
        { name: "paneer", canonicalName: "paneer", quantity: 200, unit: "g" },
        { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
        { name: "tomato", canonicalName: "tomato", quantity: 1, unit: "count" },
        { name: "rice", canonicalName: "rice", quantity: 1, unit: "cup" },
      ],
      instructions: [
        "Blend the tomato into a smooth puree.",
        "Sauté onion and garlic in butter until fragrant.",
        "Simmer spinach in the gravy, then stir in paneer.",
        "Serve hot with steamed rice.",
      ],
      nutrition: null,
    });
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).not.toContain("contradictory_instruction");
    expect(kinds).not.toContain("unexpected_instruction_ingredient");
  });

  it("detects contradictory cooking methods for the same protein in one sentence", () => {
    const validation = validateRecipeIntegrity({
      name: "Grilled Chicken",
      description: "Chicken",
      cuisine: "american",
      mealType: "dinner",
      totalTime: 30,
      servings: 2,
      dietaryTags: ["non_vegetarian"],
      allergens: ["chicken"],
      equipment: ["stove"],
      ingredients: [
        { name: "chicken", canonicalName: "chicken", quantity: 500, unit: "g" },
        { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
      ],
      instructions: [
        "Grill and boil the chicken at the same time in one pan.",
        "Serve hot with onion.",
      ],
      nutrition: null,
    });
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).toContain("contradictory_instruction");
    expect(validation.valid).toBe(false);
  });

  it("detects implausible cooking-time-to-step-count ratios", () => {
    const validation = validateRecipeIntegrity({
      name: "Quick Dish",
      description: "Quick",
      cuisine: "american",
      mealType: "snack",
      totalTime: 2,
      servings: 2,
      dietaryTags: ["vegetarian"],
      allergens: [],
      equipment: ["stove"],
      ingredients: [
        { name: "tomato", canonicalName: "tomato", quantity: 1, unit: "count" },
        { name: "pasta", canonicalName: "pasta", quantity: 180, unit: "g" },
      ],
      instructions: [
        "Prepare your ingredients and measure everything.",
        "Sauté the aromatics.",
        "Build the base.",
        "Simmer and adjust.",
        "Finish and serve.",
      ],
      nutrition: null,
    });
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).toContain("timing_implausible");
  });

  it("flags missing essential fields", () => {
    const validation = validateRecipeIntegrity({
      name: "A",
      description: "",
      cuisine: "american",
      mealType: "dinner",
      totalTime: 30,
      servings: 2,
      dietaryTags: [],
      allergens: [],
      equipment: [],
      ingredients: [],
      instructions: [],
      nutrition: null,
    });
    const kinds = validation.issues.map((i) => i.kind);
    expect(kinds).toContain("missing_field");
    expect(validation.valid).toBe(false);
  });

  it("is pure and idempotent", () => {
    const recipe = {
      name: "Spinach & Egg Curry",
      description: "Curry with spinach and eggs",
      cuisine: "indian",
      mealType: "dinner",
      totalTime: 30,
      servings: 2,
      dietaryTags: ["vegetarian", "eggetarian"],
      allergens: ["egg"],
      equipment: ["stove"],
      ingredients: [
        { name: "spinach", canonicalName: "spinach", quantity: 250, unit: "g" },
        { name: "egg", canonicalName: "egg", quantity: 4, unit: "count" },
        { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
        { name: "tomato", canonicalName: "tomato", quantity: 1, unit: "count" },
      ],
      instructions: [
        "Boil eggs and peel.",
        "Sauté onion and tomato, then simmer spinach.",
        "Add eggs and serve hot.",
      ],
      nutrition: null,
    };
    const r1 = validateRecipeIntegrity(recipe);
    const r2 = validateRecipeIntegrity(recipe);
    expect(r1).toEqual(r2);
    expect(r1.valid).toBe(true);
  });
});

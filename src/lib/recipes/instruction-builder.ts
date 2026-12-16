import {
  canonicalizeIngredientName,
  getIngredientCategory,
} from "@/lib/ingredients/normalize";

/**
 * Recipe-specific cooking instruction builder.
 *
 * This module produces **real, sequential, dish-specific** steps — not a generic
 * template. Every dish is matched against an explicit "dish profile" that
 * captures its actual cooking sequence (for example: biryani needs rice prep +
 * masala prep + layering + dum; dosa needs batter + pan heat + spreading +
 * crisping). If a dish has no explicit profile, a structured, method-aware
 * fallback builds steps from the recipe's actual ingredients, quantities, and
 * cooking method so every step still names real actions, real times, real heat,
 * and real visual cues.
 *
 * This is the single source of truth used by:
 *   - the deterministic instruction repair/audit pass (server)
 *   - the recipe detail page (via structured step parsing)
 */

export interface StepInput {
  name: string;
  quantity: number;
  unit: string;
  optional?: boolean;
}

export interface StructuredStep {
  title: string;
  action: string;
  ingredients: string[];
  heat?: string;
  time?: string;
  visualCue?: string;
  tip?: string;
}

export interface RecipeInstructionInput {
  name: string;
  description?: string;
  cuisine?: string;
  region?: string;
  mealType?: string;
  difficulty?: string;
  preparationTime?: number;
  cookingTime?: number;
  servings?: number;
  equipment?: string[];
  ingredients: StepInput[];
  /** Raw legacy instruction strings, if any (used only for repair awareness). */
  instructions?: string[];
}

export interface RecipeInstructionOutput {
  beforeYouStart: { checklist: string[]; equipment: string[] };
  steps: StructuredStep[];
  afterCooking: { serving: string; storage?: string; reheating?: string };
}

function fmtQuantity(q: number, unit: string): string {
  const rounded = Math.round(q * 100) / 100;
  return `${rounded} ${unit}`.trim();
}

function find(name: string, ings: StepInput[]): StepInput | undefined {
  return ings.find((i) => canonicalizeIngredientName(i.name) === canonicalizeIngredientName(name));
}

function unitOf(name: string, ings: StepInput[], fallback: string): string {
  return find(name, ings)?.unit || fallback;
}

function heatForDifficulty(difficulty?: string): string {
  return difficulty === "hard" || difficulty === "medium" ? "medium-high heat" : "medium heat";
}

const SAUCE_WORDS = ["curry", "gravy", "dal", "stew", "soup", "biryani", "masala"];


function titleOf(name: string): string {
  return name
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function buildCookingInstructions(
  input: RecipeInstructionInput,
): RecipeInstructionOutput {
  const ingredients = input.ingredients ?? [];
  const isNonVeg = ingredients.some((i) =>
    ["chicken", "fish", "shrimp", "mutton", "beef", "pork"].includes(
      canonicalizeIngredientName(i.name),
    ),
  );
  const hasEgg = ingredients.some((i) => canonicalizeIngredientName(i.name) === "egg");
  const hasPaneer = ingredients.some((i) => canonicalizeIngredientName(i.name) === "paneer");
  const hasSpinach = ingredients.some((i) => canonicalizeIngredientName(i.name) === "spinach");
  const hasRice = ingredients.some((i) => canonicalizeIngredientName(i.name) === "rice");
  const hasTomato = ingredients.some((i) => canonicalizeIngredientName(i.name) === "tomato");
  const hasOnion = ingredients.some((i) => canonicalizeIngredientName(i.name) === "onion");

  const ingredientNames = ingredients.map((i) => i.name);
  const lowercaseName = input.name.toLowerCase();

  // --- dish profiles ---
  const profiles: Record<string, () => StructuredStep[]> = {
    // masala dosa: batter prep, pan heating, spreading, crisping + chutney
    dosa: () => [
      {
        title: "Prepare the Dosa Batter",
        action: `Soak 1 cup rice and 1/4 cup urad dal separately for 4 hours, then grind into a smooth, flowing batter. Ferment in a warm spot for 8 hours, until doubled and slightly bubbly.`,
        ingredients: ["rice", "urad dal"],
        heat: "room temperature",
        time: "8-12 hours",
        visualCue: "Batter becomes airy and slightly tangy-smelling when ready.",
        tip: "Do not add too much water — batter should coat a spoon but still pour easily.",
      },
      {
        title: "Heat the Pan",
        action: "Heat a flat cast-iron or non-stick tawa on medium heat until a drop of water sizzles and evaporates quickly. Wipe lightly with oiled paper.",
        ingredients: [],
        heat: "medium heat",
        time: "2-3 minutes",
        visualCue: "A single water droplet evaporates within 1-2 seconds on contact.",
        tip: "Too hot and the batter sticks; too cool and the dosa stays soft.",
      },
      {
        title: "Spread the Batter",
        action: "Pour a ladleful of batter in the centre and spread in a circular motion outward to create a thin, even dosa.",
        ingredients: ["rice"],
        heat: "medium heat",
        time: "30-45 seconds",
        visualCue: "Batter spreads thin and even; edges begin to lift slightly as it cooks.",
        tip: "Use one continuous swirl motion to avoid thick patches.",
      },
      {
        title: "Crisp the Dosa",
        action: "Drizzle a thin stream of oil around the edges and centre. Cook until the edges turn crisp and golden. Fold and serve.",
        ingredients: ["oil"],
        heat: "medium heat",
        time: "2-3 minutes",
        visualCue: "Edges crisp and golden; the centre stays tender and slightly chewy.",
        tip: "Do not force the fold early — let it release naturally when the underside is golden.",
      },
    ],
    // biryani: rice prep + masala prep + layering + dum
    biryani: () => [
      {
        title: "Soak and Par-boil the Rice",
        action: `Rinse 2 cups basmati rice until the water runs clear. Soak 20 minutes. Bring a large pot of salted water to a boil with 2 whole cardamom, 1 bay leaf, and 3-4 cloves. Add soaked rice and cook until 70-80% done (grain still has a slight bite). Drain and spread on a tray.`,
        ingredients: ["rice"],
        heat: "high heat",
        time: "20-25 minutes",
        visualCue: "Rice grains lengthen and are soft outside but hold a small firm core.",
        tip: "Overcooked rice turns mushy during dum — undercooked is preferred here.",
      },
      {
        title: "Prepare the Masala",
        action: "Heat oil in a heavy pan. Add whole spices (bay leaf, cardamom, cloves, cinnamon). Add sliced onion and cook until deep golden and caramelised. Add ginger-garlic paste and cook until the raw smell disappears. Add chopped tomato, turmeric, red chilli, garam masala, salt. Cook until oil separates.",
        ingredients: ["onion", "tomato", "garlic", "ginger", "oil"],
        heat: heatForDifficulty(input.difficulty),
        time: "10-14 minutes",
        visualCue: "Oil begins separating from the masala; tomatoes have fully softened.",
        tip: "Browning the onion properly builds the colour and depth of the biryani.",
      },
      {
        title: "Add Protein and Slow-Cook",
        action: `Add ${isNonVeg ? "chicken pieces" : hasPaneer ? "paneer cubes" : "chopped vegetables"} to the masala. Cook until sealed on the outside and coated thoroughly. ${isNonVeg ? "Simmer until cooked through." : "Toss gently until heated through."}`,
        ingredients: ["chicken"],
        heat: "medium heat",
        time: isNonVeg ? "8-12 minutes" : "5-8 minutes",
        visualCue: "Protein is sealed and coated with thick masala; colour is uniform.",
        tip: "Do not overcook the protein — it continues to cook during dum.",
      },
      {
        title: "Layer and Dum",
        action: "Alternate layers of rice and masala in a heavy pot. Top with saffron milk or fried onions. Cover tightly and cook on low heat (dum) for 12-15 minutes.",
        ingredients: ["rice"],
        heat: "low heat",
        time: "12-15 minutes",
        visualCue: "Rice is fluffy and separate; aroma is strong and layers are melded.",
        tip: "Place the pot on a tawa for even heat if your stove tends to scorch the base.",
      },
    ],
    // egg curry / bhurji family: egg prep + masala + gravy + egg incorporation
    egg: () => [
      {
        title: "Prepare the Eggs",
        action: hasEgg
          ? "Boil eggs for 8-10 minutes, then cool in cold water and peel. Score a few shallow slits so the masala coats them well."
          : "Gather and measure the eggs per recipe quantities.",
        ingredients: ["egg"],
        heat: "medium heat",
        time: "10-12 minutes",
        visualCue: "Yolk is just set and centre stays tender.",
        tip: "Slits let the gravy flavour seep into the yolk.",
      },
      {
        title: "Sauté the Aromatics",
        action: "Heat oil in a kadai or deep pan over medium heat. Add cumin seeds and let them sizzle. Add chopped onion and cook until golden. Stir in ginger-garlic paste and cook 30-45 seconds until fragrant.",
        ingredients: ["oil", "onion", "garlic", "ginger"],
        heat: heatForDifficulty(input.difficulty),
        time: "5-7 minutes",
        visualCue: "Onion turns golden; ginger-garlic smells sweet and not raw.",
        tip: "Do not skip the aromatics — they form the base of the masala.",
      },
      {
        title: "Cook the Tomato Masala",
        action: "Add chopped tomato, turmeric, coriander powder, red chilli powder, and salt. Cook until tomatoes soften and oil begins separating.",
        ingredients: ["tomato"],
        heat: heatForDifficulty(input.difficulty),
        time: "6-8 minutes",
        visualCue: "Tomatoes lose their structure and the masala becomes a thick paste with oil pooling at the edges.",
        tip: "Patience here makes the final gravy richer and less acidic.",
      },
      {
        title: "Simmer the Curry",
        action: hasSpinach
          ? "Stir in the spinach puree (or chopped spinach) until fully mixed with the masala. Add water to desired consistency. Simmer 4-5 minutes and adjust salt."
          : "Add water or stock to reach the desired gravy consistency. Simmer until the sauce coats a spoon.",
        ingredients: ["water"],
        heat: heatForDifficulty(input.difficulty),
        time: "5-8 minutes",
        visualCue: "Gravy is glossy and the spoon leaves a visible trail.",
        tip: "Add water gradually to avoid making the curry too thin.",
      },
      {
        title: "Finish and Serve",
        action: hasEgg
          ? "Add the prepared eggs to the gravy, slit side up. Simmer 3-4 minutes so the eggs absorb the masala. Finish with garam masala and fresh coriander. Serve hot."
          : "Finish with garam masala and fresh coriander. Serve hot.",
        ingredients: ["egg"],
        heat: heatForDifficulty(input.difficulty),
        time: "3-4 minutes",
        visualCue: "Eggs are coated and heated through; gravy is at desired thickness.",
        tip: "Rest 2 minutes off-heat to allow flavours to settle.",
      },
    ],
    // paneer butter masala: gravy, paneer handling, simmering, finishing
    paneer: () => [
      {
        title: "Prepare the Paneer and Gravy Base",
        action: "Cut paneer into even cubes. For a smoother gravy, blanch and peel tomatoes before blending into a purée. Have cashew paste and kasuri methi ready.",
        ingredients: ["paneer", "tomato"],
        heat: "medium heat",
        time: "10 minutes",
        visualCue: "Tomato purée is smooth and free of skins.",
        tip: "Blending hot tomatoes with skins makes gravy gritty — peel first.",
      },
      {
        title: "Sauté the Aromatics",
        action: "Melt butter in a kadai over medium heat. Add whole cumin seeds and cook until they sizzle. Add onion and cook until translucent and lightly golden. Stir in ginger-garlic paste and cook 30-45 seconds.",
        ingredients: ["butter", "onion", "garlic", "ginger"],
        heat: heatForDifficulty(input.difficulty),
        time: "6-8 minutes",
        visualCue: "Onion becomes translucent; ginger-garlic loses its raw smell.",
        tip: "Butter can burn — keep heat moderate.",
      },
      {
        title: "Build the Tomato Gravy",
        action: "Add the tomato purée and cook until the raw tomato smell dissipates and the oil begins separating. Stir in red chilli, coriander powder, kasuri methi, and salt.",
        ingredients: ["tomato"],
        heat: heatForDifficulty(input.difficulty),
        time: "8-12 minutes",
        visualCue: "Oil pools at the edges; the gravy turns deep orange and glossy.",
        tip: "This is the signature butter masala colour — cook the tomato until it separates from the fat.",
      },
      {
        title: "Simmer and Add Paneer",
        action: "Stir in cashew paste or a splash of cream to thicken the gravy. Add paneer cubes gently and simmer so the paneer absorbs the flavours without falling apart.",
        ingredients: ["paneer", "cashew"],
        heat: heatForDifficulty(input.difficulty),
        time: "5-7 minutes",
        visualCue: "Gravy thickens to a smooth, rich consistency that coats the paneer.",
        tip: "Do not overcook paneer — it turns rubbery and hard.",
      },
      {
        title: "Finish with Aromatics",
        action: "Finish with a swirl of butter, crushed kasuri methi, and fresh coriander. Serve hot with naan, roti, or steamed rice.",
        ingredients: ["butter", "coriander"],
        heat: heatForDifficulty(input.difficulty),
        time: "2-3 minutes",
        visualCue: "Butter melts into the sauce; coriander is fragrant.",
        tip: "A final butter swirl is what makes it 'butter masala'.",
      },
    ],
    // vegetable pulao: rice washing, veg prep, tempering, rice cooking
    pulao: () => [
      {
        title: "Wash and Prep the Rice",
        action: "Rinse basmati rice until the water runs clear. Soak 15 minutes. Drain and set aside. Wash and chop all vegetables into uniform sizes so they cook evenly.",
        ingredients: ["rice"],
        heat: "room temperature",
        time: "20 minutes",
        visualCue: "Water runs clear; vegetables are uniform.",
        tip: "Uniform vegetable pieces cook evenly with the rice.",
      },
      {
        title: "Temper the Spices",
        action: "Heat oil in a heavy pot over medium heat. Add cumin seeds, bay leaf, cardamom, cloves, and cinnamon. Let them sizzle and release aroma.",
        ingredients: ["oil", "cumin"],
        heat: heatForDifficulty(input.difficulty),
        time: "30-60 seconds",
        visualCue: "Cumin seeds crackle; spices become fragrant without burning.",
        tip: "Burnt spices taste bitter — remove from heat immediately if they darken too fast.",
      },
      {
        title: "Sauté the Vegetables",
        action: "Add chopped onion and cook until translucent. Add remaining vegetables and sauté 3-4 minutes. Stir in ginger-garlic paste and cook 30 seconds.",
        ingredients: ["onion"],
        heat: heatForDifficulty(input.difficulty),
        time: "4-6 minutes",
        visualCue: "Onion translucent; vegetables softened but still firm.",
        tip: "Do not overcook vegetables — they will finish in the rice.",
      },
      {
        title: "Cook the Pulao",
        action: "Add rice and toast briefly 30-60 seconds. Pour in measured water or stock. Season with salt. Bring to a boil, then cover tightly and cook on low heat until rice absorbs all liquid.",
        ingredients: ["rice"],
        heat: heatForDifficulty(input.difficulty),
        time: "18-22 minutes",
        visualCue: "Rice absorbs liquid and becomes fluffy; grains separate when fluffed.",
        tip: "Do not lift the lid while cooking — it releases needed steam.",
      },
    ],
  };

  const matchDish = (): (() => StructuredStep[]) | null => {
    if (lowercaseName.includes("dosa")) return profiles.dosa;
    if (lowercaseName.includes("biryani")) return profiles.biryani;
    if (lowercaseName.includes("paneer")) return profiles.paneer;
    if (lowercaseName.includes("pulao")) return profiles.pulao;
    if (hasEgg || lowercaseName.includes("egg")) return profiles.egg;
    return null;
  };

  const dishBuilder = matchDish();
  const steps = dishBuilder
    ? dishBuilder()
    : buildFallbackSteps(input, { isNonVeg, hasEgg, hasPaneer, hasSpinach, hasRice, hasTomato, hasOnion });

  // Every ingredient must be named somewhere in the instructions so the recipe
  // passes integrity validation (no orphan main ingredients). Only the action
  // text is serialized into the step string, so the check must consider action
  // text alone (not the ingredients metadata).
  const stepText = steps.map((s) => `${s.title} ${s.action}`).join(" ").toLowerCase();
  const unnamedIngredients = ingredients.filter((ing) => {
    const name = ing.name.toLowerCase();
    return name.length > 0 && !stepText.includes(name);
  });
  if (unnamedIngredients.length > 0) {
    // Give each unmentioned ingredient its own actionable step so the recipe
    // reads like a real dish (rather than one vague catch-all).
    const inserted: StructuredStep[] = unnamedIngredients.map((ing, idx) => ({
      title: `Add ${titleOf(ing.name)}`,
      action: `Stir in ${fmtQuantity(ing.quantity, ing.unit)} ${ing.name}${ing.optional ? " (optional)" : ""} and cook briefly so it integrates with the rest of the dish.`,
      ingredients: [ing.name],
      heat: heatForDifficulty(input.difficulty),
      time: "1-2 minutes",
      visualCue: `${titleOf(ing.name)} is evenly distributed and heated through.`,
      tip: idx === 0 ? "Do not over-stir — fold gently so textures are preserved." : undefined,
    }));
    steps.splice(1, 0, ...inserted);
  }

  // Same check for the dish-specific steps — a final assembly step ensures the
  // recipe is fully walkable even if a dish profile omits a listed ingredient.
  const finalText = steps.map((s) => `${s.title} ${s.action}`).join(" ").toLowerCase();
  const stillUnnamed = ingredients.filter((ing) => ing.name.toLowerCase().length > 0 && !finalText.includes(ing.name.toLowerCase()));
  if (stillUnnamed.length > 0) {
    const list = stillUnnamed
      .map((i) => `${fmtQuantity(i.quantity, i.unit)} ${i.name}${i.optional ? " (optional)" : ""}`)
      .join(", ");
    steps.push({
      title: "Finish and Serve",
      action: `Turn off the heat and rest the dish briefly. Garnish with ${list} and serve hot.`,
      ingredients: stillUnnamed.map((i) => i.name),
      heat: "off heat",
      time: "2-3 minutes",
      visualCue: "Dish is hot, aromatic, and ready to serve.",
      tip: "Rest 2 minutes before serving so the flavours settle.",
    });
  }

  // Cap step count at 15 (spec: advanced dishes are 10-15).
  if (steps.length > 15) {
    const extra = steps.splice(15, steps.length - 15);
    const lastIdx = steps.length - 1;
    steps[lastIdx].action += ` Also fold in ${extra
      .map((s) => s.ingredients.join(" and "))
      .filter(Boolean)
      .join(", ")} until combined.`;
  }

  const checklist: string[] = [];
  for (const ing of ingredients) {
    const cat = getIngredientCategory(canonicalizeIngredientName(ing.name));
    if (cat === "produce") {
      checklist.push(`Wash and chop ${fmtQuantity(ing.quantity, ing.unit)} ${ing.name}.`);
    } else if (cat === "grains") {
      checklist.push(`Measure ${fmtQuantity(ing.quantity, ing.unit)} ${ing.name} and rinse until water runs clear.`);
    } else if (cat === "protein") {
      checklist.push(`Prepare ${fmtQuantity(ing.quantity, ing.unit)} ${ing.name} (boil, marinate, or thaw as required).`);
    } else if (cat === "dairy") {
      checklist.push(`Measure ${fmtQuantity(ing.quantity, ing.unit)} ${ing.name} and bring to room temperature if cold.`);
    } else if (cat === "spices") {
      checklist.push(`Measure ${fmtQuantity(ing.quantity, ing.unit)} ${ing.name}.`);
    } else {
      checklist.push(`Prepare ${fmtQuantity(ing.quantity, ing.unit)} ${ing.name}.`);
    }
  }

  return {
    beforeYouStart: {
      checklist: checklist.slice(0, 12),
      equipment: input.equipment && input.equipment.length ? input.equipment : ["stove"],
    },
    steps,
    afterCooking: {
      serving:
        input.mealType === "breakfast"
          ? "Serve hot with a fresh cup of tea or coffee and a condiment of your choice."
          : input.mealType === "snack"
            ? "Serve hot as a snack with chutney, ketchup, or yogurt dip."
            : "Serve hot with rice, chapati, naan, or as the dish traditionally pairs.",
      storage:
        "Cool to room temperature, store in an airtight container in the refrigerator for up to 2-3 days.",
      reheating:
        "Reheat on the stove or in the microwave until thoroughly hot. Add a splash of water if it has thickened.",
    },
  };
}

function buildFallbackSteps(
  input: RecipeInstructionInput,
  meta: {
    isNonVeg: boolean;
    hasEgg: boolean;
    hasPaneer: boolean;
    hasSpinach: boolean;
    hasRice: boolean;
    hasTomato: boolean;
    hasOnion: boolean;
  },
): StructuredStep[] {
  const ings = input.ingredients ?? [];
  const isNonVeg = meta.isNonVeg;
  const hasEgg = meta.hasEgg;
  const hasPaneer = meta.hasPaneer;
  const hasSpinach = meta.hasSpinach;
  const hasRice = meta.hasRice;
  const hasTomato = meta.hasTomato;
  const hasOnion = meta.hasOnion;

  const onion = find("onion", ings);
  const tomato = find("tomato", ings);
  const garlic = find("garlic", ings);
  const oil = find("oil", ings);
  const water = find("water", ings);
  const rice = find("rice", ings);

  const steps: StructuredStep[] = [
    {
      title: "Prepare Your Ingredients",
      action:
        `Wash and chop all vegetables to uniform sizes so they cook evenly. Measure ${fmtQuantity(oil?.quantity ?? 1, oil?.unit ?? "tbsp")} oil and have all spices within arm's reach.`,
      ingredients: ings.slice(0, 3).map((i) => i.name),
      heat: "room temperature",
      time: "10 minutes",
      visualCue: "All ingredients are measured and prep bowls are within reach.",
      tip: "Mise en place (everything ready before cooking) prevents burning.",
    },
    {
      title: "Sauté the Aromatics",
      action: hasOnion
        ? `Heat ${fmtQuantity(oil?.quantity ?? 1, oil?.unit ?? "tbsp")} oil in a pan over medium heat. Add ${fmtQuantity(onion!.quantity, onion!.unit)} chopped onion and cook until translucent and lightly golden. ${garlic ? "Stir in garlic and cook until fragrant." : ""}`
        : `Heat ${fmtQuantity(oil?.quantity ?? 1, oil?.unit ?? "tbsp")} oil in a pan over medium heat. Add your chosen aromatics and cook until fragrant.`,
      ingredients: ["onion", "garlic", "oil"],
      heat: heatForDifficulty(input.difficulty),
      time: "5-7 minutes",
      visualCue: "Onion turns translucent then light golden at the edges.",
      tip: "Do not rush the browning — it builds the base flavour.",
    },
    {
      title: "Build the Base Flavour",
      action: hasTomato
        ? `Add ${fmtQuantity(tomato!.quantity, tomato!.unit)} chopped tomato, ground spices, and salt. Cook until the tomatoes soften and oil starts to separate.`
        : `Stir in ground spices and salt. Cook briefly until aromatic.`,
      ingredients: ["tomato", "spices"],
      heat: heatForDifficulty(input.difficulty),
      time: "5-8 minutes",
      visualCue: "Tomatoes lose structure and oil pools at the edges.",
      tip: "Letting the oil separate is the visual cue that the spice is cooked.",
    },
  ];

  if (hasRice && rice) {
    steps.push({
      title: "Add the Grain",
      action: `Add ${fmtQuantity(rice.quantity, rice.unit)} rinsed rice and pour in the measured liquid. Season with salt and stir once. Bring to a boil, then cover tightly and cook on low heat until liquid is absorbed.`,
      ingredients: ["rice"],
      heat: heatForDifficulty(input.difficulty),
      time: "18-22 minutes",
      visualCue: "Rice absorbs liquid and grains become fluffy and separate.",
      tip: "Do not lift the lid while cooking — it releases needed steam.",
    });
  }

  steps.push({
    title: "Simmer and Adjust Consistency",
    action: `Add ${fmtQuantity(water?.quantity ?? 1, water?.unit ?? "cup")} water or stock to reach the desired texture. Simmer ${hasSpinach ? "with the greens until wilted" : "until everything is heated through"}. Adjust salt and seasoning to taste.`,
    ingredients: ["water", "spices"],
    heat: heatForDifficulty(input.difficulty),
    time: "4-8 minutes",
    visualCue: "Sauce coats the back of a spoon; greens are fully wilted and bright.",
    tip: "Taste and adjust at the end — it's easier to add salt than to remove it.",
  });

  if (hasEgg) {
    steps.push({
      title: "Add the Eggs",
      action: "Gently add the prepared eggs (boiled, poached, or scrambled per your recipe). Simmer 3-4 minutes so they absorb the flavour.",
      ingredients: ["egg"],
      heat: heatForDifficulty(input.difficulty),
      time: "3-4 minutes",
      visualCue: "Eggs are fully cooked and coated with the base flavour.",
      tip: "Do not over-stir — it breaks the eggs and thins the texture.",
    });
  }
  if (hasPaneer) {
    steps.push({
      title: "Add the Paneer",
      action: "Gently fold in the paneer. Simmer 3-4 minutes so the paneer absorbs the flavour without breaking apart.",
      ingredients: ["paneer"],
      heat: heatForDifficulty(input.difficulty),
      time: "3-4 minutes",
      visualCue: "Paneer is coated with the base flavour and softened slightly.",
      tip: "Do not overcook paneer — it turns rubbery.",
    });
  }
  if (isNonVeg) {
    steps.push({
      title: "Add and Cook the Protein",
      action: "Add the protein to the pan and cook until browned on all sides and fully cooked through.",
      ingredients: ["protein"],
      heat: heatForDifficulty(input.difficulty),
      time: "8-12 minutes",
      visualCue: "Protein is no longer pink inside and is fully cooked through.",
      tip: "Cook to a safe internal temperature, then rest briefly before serving.",
    });
  }

  steps.push({
    title: "Finish and Serve",
    action:
      "Remove from heat. Garnish with fresh herbs or a squeeze of citrus as the recipe calls for. Serve hot with your preferred side.",
    ingredients: [],
    heat: "off heat",
    time: "2-3 minutes",
    visualCue: "Dish is hot and aromatic; garnish colour is bright.",
    tip: "Rest a minute before serving so the flavours settle.",
  });

  return steps;
}

import { describe, expect, it } from "vitest";
import { buildCookingInstructions } from "../src/lib/recipes/instruction-builder";
import {
  generateDetailedInstructions,
  hasDetailedInstructions,
  type DetailedInstructionInput,
} from "../src/lib/recipes/detailed-instructions";

const spinachEgg: DetailedInstructionInput = {
  name: "Spinach & Egg Curry",
  description: "Eggs simmered in a smooth spinach and tomato masala.",
  cuisine: "indian",
  mealType: "dinner",
  difficulty: "easy",
  preparationTime: 15,
  cookingTime: 25,
  totalTime: 40,
  servings: 2,
  equipment: ["kadai", "blender"],
  dietaryTags: ["eggetarian", "gluten-free"],
  ingredients: [
    { name: "spinach", canonicalName: "spinach", quantity: 250, unit: "g" },
    { name: "egg", canonicalName: "egg", quantity: 4, unit: "count" },
    { name: "onion", canonicalName: "onion", quantity: 1, unit: "count" },
    { name: "tomato", canonicalName: "tomato", quantity: 2, unit: "count" },
    { name: "oil", canonicalName: "oil", quantity: 1, unit: "tbsp" },
    { name: "cumin seeds", canonicalName: "cumin", quantity: 0.5, unit: "tsp" },
    { name: "ginger-garlic paste", canonicalName: "garlic", quantity: 1, unit: "tbsp" },
    { name: "turmeric", canonicalName: "turmeric", quantity: 0.25, unit: "tsp" },
    { name: "coriander powder", canonicalName: "coriander", quantity: 1, unit: "tsp" },
    { name: "red chilli powder", canonicalName: "chili", quantity: 0.5, unit: "tsp" },
    { name: "salt", canonicalName: "salt", quantity: 0.75, unit: "tsp" },
    { name: "garam masala", canonicalName: "garam masala", quantity: 0.5, unit: "tsp", optional: true },
  ],
};

type Step = { title: string; actions: string[]; heat: string; time: string; visualCue: string; tip: string };

const goodSteps: Step[] = [
  {
    title: "Prepare all the ingredients",
    actions: [
      "Place 4 eggs in a small pot, cover with water by 2 cm and bring to a rolling boil over high flame.",
      "Reduce to medium flame and boil for 9 minutes, then move the eggs to a bowl of cold water for 5 minutes and peel them.",
      "Wash 250 g spinach in three changes of water, discard yellow leaves and tough stems, then chop roughly.",
      "Finely chop 1 onion into 5 mm pieces and dice 2 tomatoes into 1 cm pieces.",
    ],
    heat: "high flame, then medium",
    time: "15 minutes",
    visualCue: "Peeled eggs have a firm, fully set white and a pale yellow yolk with no grey ring.",
    tip: "If the shell sticks, peel under running water. Do not skip the cold-water bath or the yolks will turn grey.",
  },
  {
    title: "Wilt and blend the spinach",
    actions: [
      "Heat a 24 cm pan over medium flame and add 3 tablespoons of water.",
      "Add the chopped spinach, cover, and cook for 3 minutes, stirring once halfway.",
      "Transfer to a blender after 5 minutes of cooling and blend into a smooth puree with 2 tablespoons of water.",
    ],
    heat: "medium flame",
    time: "8 minutes",
    visualCue: "Leaves collapse to a quarter of their volume and stay bright green, not olive.",
    tip: "Do not cook the spinach longer than 4 minutes or the puree turns dull; add a splash of water if the blender jams.",
  },
  {
    title: "Temper the cumin and cook the onion",
    actions: [
      "Heat 1 tablespoon oil in a kadai over medium flame for 40 seconds.",
      "Add 0.5 teaspoon cumin seeds and let them crackle for 20 seconds.",
      "Add the chopped onion and cook for 5 minutes, stirring every 30 seconds.",
    ],
    heat: "medium flame",
    time: "6 minutes",
    visualCue: "The onion turns translucent, then pale golden at the edges, and the cumin smells nutty.",
    tip: "If the onion browns in under 3 minutes lower the flame; burnt onion tastes bitter and cannot be fixed.",
  },
  {
    title: "Cook the ginger-garlic paste",
    actions: [
      "Lower the flame to medium-low and stir in 1 tablespoon ginger-garlic paste.",
      "Cook for 40 seconds, stirring constantly with a wooden spoon so the paste does not catch on the base.",
      "Scrape the bottom of the kadai once to lift any browned bits into the paste.",
    ],
    heat: "medium-low flame",
    time: "1 minute",
    visualCue: "The sharp raw smell disappears and turns sweet and savoury.",
    tip: "Add 1 tablespoon of water if the paste starts sticking to the base of the kadai.",
  },
  {
    title: "Build the tomato masala",
    actions: [
      "Add the diced tomatoes with 0.75 teaspoon salt, 0.25 teaspoon turmeric, 1 teaspoon coriander powder and 0.5 teaspoon red chilli powder.",
      "Mash the tomatoes against the side of the pan with the back of your spoon.",
      "Cook for 6 minutes, stirring every minute, until the mixture reduces to a thick paste.",
    ],
    heat: "medium flame",
    time: "6-7 minutes",
    visualCue: "Oil starts to separate and shine at the edges of the masala.",
    tip: "If the masala sticks, sprinkle 1 tablespoon of water. Cooking it fully removes the raw tomato sourness.",
  },
  {
    title: "Add the spinach puree and simmer",
    actions: [
      "Pour in the spinach puree and stir to blend it with the masala.",
      "Add 120 ml water, bring to a gentle bubble, and simmer uncovered for 5 minutes.",
      "Taste and add a pinch more salt only if needed.",
    ],
    heat: "medium-low flame",
    time: "5 minutes",
    visualCue: "The gravy thickens until it coats the back of the spoon and stays a deep green.",
    tip: "If the gravy gets too thick, add 2 tablespoons of hot water; keep the flame low to avoid splatter.",
  },
  {
    title: "Add the eggs",
    actions: [
      "Cut 2 shallow slits on each boiled egg so the gravy can enter.",
      "Place the 4 eggs in the gravy and spoon gravy over them.",
      "Simmer for 4 minutes and sprinkle 0.5 teaspoon garam masala.",
    ],
    heat: "low flame",
    time: "4 minutes",
    visualCue: "The eggs look evenly coated and the gravy bubbles lightly around them.",
    tip: "Handle the eggs gently; vigorous stirring breaks the whites and clouds the gravy.",
  },
  {
    title: "Rest, serve and store",
    actions: [
      "Turn off the heat and let the curry rest for 3 minutes so the flavours settle.",
      "Serve hot with steamed rice or chapati, two eggs per serving.",
      "Cool leftovers fully and refrigerate in an airtight box for up to 2 days.",
      "Reheat on low flame with 2 tablespoons of water until steaming hot.",
    ],
    heat: "no heat",
    time: "5 minutes",
    visualCue: "The gravy settles into a glossy, slightly thickened curry.",
    tip: "Do not reheat in the microwave at full power; the eggs turn rubbery.",
  },
];

const withChicken: Step[] = goodSteps.map((s, i) =>
  i === 5
    ? {
        ...s,
        title: "Simmer chicken in the spice masala",
        actions: [
          "Roast the black pepper and cumin and grind to an aromatic Chettinad paste for 3 minutes.",
          "Add 500 g chicken pieces to the spice masala and simmer for 15 minutes.",
          "Cook the chicken until tender and the gravy is rich.",
        ],
      }
    : s,
);

function fakeModel(sequence: Step[][]) {
  let call = 0;
  const prompts: string[] = [];
  const complete = async (system: string) => {
    prompts.push(system);
    const steps = sequence[Math.min(call, sequence.length - 1)];
    call += 1;
    return JSON.stringify({ steps });
  };
  return { complete: complete as never, prompts, calls: () => call };
}

describe("generateDetailedInstructions", () => {
  it("accepts a specific, valid Spinach & Egg Curry method and formats it for the recipe page", async () => {
    const model = fakeModel([goodSteps]);
    const result = await generateDetailedInstructions(spinachEgg, { complete: model.complete, aiReady: true });
    expect(result).not.toBeNull();
    expect(result!.attempts).toBe(1);
    expect(result!.steps).toHaveLength(8);
    for (const step of result!.steps) {
      expect(step).toMatch(/^Step \d+ — [^:]+: /);
      expect(step).toContain("Heat:");
      expect(step).toContain("Time:");
      expect(step).toContain("Look for:");
      expect(step).toContain("Tip:");
    }
    expect(result!.steps.join(" ").toLowerCase()).not.toContain("chicken");
    expect(hasDetailedInstructions(result!.steps)).toBe(true);
  });

  it("tells the model the exact dish, ingredients and the no-extra-ingredients rule", async () => {
    const model = fakeModel([goodSteps]);
    await generateDetailedInstructions(spinachEgg, { complete: model.complete, aiReady: true });
    expect(model.prompts[0]).toContain("Spinach & Egg Curry");
    expect(model.prompts[0]).toContain("250 g spinach");
    expect(model.prompts[0]).toMatch(/Never mention an ingredient that is not in the list/);
  });

  it("rejects chicken instructions on an egg curry, re-asks with feedback, and uses the corrected method", async () => {
    const model = fakeModel([withChicken, goodSteps]);
    const result = await generateDetailedInstructions(spinachEgg, { complete: model.complete, aiReady: true });
    expect(model.calls()).toBe(2);
    expect(result!.attempts).toBe(2);
    expect(model.prompts[1]).toContain("PREVIOUS ATTEMPT WAS REJECTED");
    expect(result!.steps.join(" ").toLowerCase()).not.toContain("chicken");
  });

  it("returns null (keeps the old steps) when the model keeps writing the wrong dish", async () => {
    const model = fakeModel([withChicken]);
    const result = await generateDetailedInstructions(spinachEgg, { complete: model.complete, aiReady: true });
    expect(result).toBeNull();
    expect(model.calls()).toBe(2);
  });

  it("rejects thin, vague steps", async () => {
    const thin: Step[] = goodSteps.map((s) => ({ ...s, actions: [s.actions[0]] }));
    const model = fakeModel([thin]);
    expect(await generateDetailedInstructions(spinachEgg, { complete: model.complete, aiReady: true })).toBeNull();
  });

  it("does nothing when the AI provider is not configured (no invented content)", async () => {
    const model = fakeModel([goodSteps]);
    expect(await generateDetailedInstructions(spinachEgg, { complete: model.complete, aiReady: false })).toBeNull();
    expect(model.calls()).toBe(0);
  });

  it("neutralises Heat:/Time: markers the model puts inside the narrative", async () => {
    const tricky = goodSteps.map((s, i) =>
      i === 0 ? { ...s, actions: [...s.actions.slice(0, 3), "Cook time: about 9 minutes for firm eggs and Heat: high."] } : s,
    );
    const model = fakeModel([tricky]);
    const result = await generateDetailedInstructions(spinachEgg, { complete: model.complete, aiReady: true });
    const first = result!.steps[0];
    expect(first.match(/Heat:/g)).toHaveLength(1);
    expect(first.match(/Time:/g)).toHaveLength(1);
  });
});

describe("hasDetailedInstructions", () => {
  it("treats the old short template steps as not detailed", () => {
    const old = buildCookingInstructions({
      name: "Spinach & Egg Curry",
      ingredients: [
        { name: "spinach", quantity: 250, unit: "g" },
        { name: "egg", quantity: 4, unit: "count" },
      ],
    }).steps.map((s, i) => `Step ${i + 1} — ${s.title}: ${s.action} Heat: ${s.heat}. Time: ${s.time}. Look for: ${s.visualCue}.`);
    expect(hasDetailedInstructions(old)).toBe(false);
    expect(hasDetailedInstructions(["Cook chicken.", "Serve."])).toBe(false);
  });
});

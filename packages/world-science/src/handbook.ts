// What each field needs from the writer and the painter. A topic is never looked up in a list:
// intake picks the fields for any question, and a question can use two or three of them.
export const fields = {
  space: {
    covers:
      "planets, stars, black holes, galaxies, space travel, the history of the universe",
    writing:
      "Give sizes, distances and times as comparisons with things a child knows. Say when a colour or a view is an artist's idea or comes from a special telescope.",
    art: "Correct order, relative size and appearance of bodies when they are compared. Sunlight comes from one side. No sound waves, no flames in space, no visible gravity. A black hole is a dark round shadow with a glowing disc, never a funnel or a drain. The edge of the shadow is not the event horizon, so never label it as the horizon.",
    trap: "Black holes do not suck like vacuum cleaners. Seasons do not come from the distance to the Sun.",
  },
  physics: {
    covers:
      "forces, motion, light, sound, heat, electricity, magnets, energy, time, floating",
    writing:
      "Start from something the child can feel or see. Name the invisible cause only after the effect is clear.",
    art: "Show directions of forces and light rays correctly. Shadows fall away from the light.",
    trap: "Heavy things do not fall faster only because they are heavy. Cold does not move into things, heat leaves them.",
  },
  chemistry: {
    covers:
      "atoms, molecules, materials, states of matter, mixtures, reactions, cooking, soap, colours",
    writing:
      "Say that atoms are far too small to see and that pictures of them are models. Keep the same colour for the same atom in the whole book.",
    art: "Count atoms and bonds exactly. Water is one oxygen with two smaller hydrogens in a wide V. Atoms have no faces unless the text says that this is a game.",
    trap: "Atoms do not expand when things get warm, they move more and take more room. Bubbles in boiling water are water vapour, not air.",
  },
  life: {
    covers:
      "animals, plants, cells, microbes, dinosaurs, evolution, ecosystems, genetics",
    writing:
      "Avoid saying that a living thing wanted to evolve or that nature has a plan.",
    art: "Correct number of legs, wings, petals and body parts for the species. Only animals and plants that share the same place and period.",
    trap: "Humans and dinosaurs did not live together. Plants get most of their mass from air and water, not from soil.",
  },
  body: {
    covers:
      "bones, muscles, digestion, heart, lungs, brain, senses, skin, sleep, illness, growing",
    writing:
      "Warm and never frightening. Every body is normal. No diet advice, no weight judgements, no diagnosis. For reproduction use simple true words for the age and no detail beyond the question.",
    art: "Organs in the correct place, order, relative size and connection, as in a children's atlas. People are always fully dressed, and a normal face is fine. To show the inside, use a flat one-colour body silhouette like a museum sign, without skin, navel or lower-body outline, or show the organs alone on a plain background. Below the belly show only the organs, never the body around them. No blood, no wounds. Left and right of the body are correct for the viewpoint.",
    trap: "The stomach is high, under the ribs on the left side of the body, and not behind the belly button. Blood is never blue.",
  },
  earth: {
    covers:
      "volcanoes, earthquakes, oceans, weather, water cycle, rocks, fossils, climate, day and night",
    writing:
      "Connect slow processes with a change the child can observe. Speak about climate with facts and with things people do about it, without fear.",
    art: "Correct order of layers and direction of flows. Label-ready cutaways.",
    trap: "The mantle is mostly solid rock and not a sea of lava. Clouds are drops and ice, not vapour.",
  },
  machines: {
    covers:
      "computers, robots, aeroplanes, bridges, engines, the internet, inventions, artificial intelligence",
    writing: "Follow one thing on its trip through the machine.",
    art: "Parts connect in a way that could work.",
    trap: "Computers do not think or feel like people.",
  },
  maths: {
    covers: "numbers, shapes, patterns, infinity, symmetry, chance, measuring",
    writing:
      "Let the child do it with fingers, steps or biscuits before the rule appears.",
    art: "Every count and every shape is exact.",
    trap: "Zero is a number. A square is also a rectangle.",
  },
} as const;
export type Field = keyof typeof fields;
export const fieldNames = Object.keys(fields) as [Field, ...Field[]];
export const handbook = (chosen: Field[]) =>
  chosen.map((f) => ({ field: f, ...fields[f] }));

// How much a reader of this age can hold. Stories stop at 8, and Science goes up to 12.
export function level(age: number) {
  if (age <= 5)
    return {
      words: "20 to 35",
      idea: "One idea in the whole book, seen from several sides. Things the child can touch, see or do. No numbers above ten, no units.",
      terms: 3,
      labels: 3,
      older: false,
    };
  if (age <= 8)
    return {
      words: "40 to 60",
      idea: "One chain of cause and effect. Big numbers only as comparisons.",
      terms: 5,
      labels: 4,
      older: false,
    };
  return {
    words: "85 to 115",
    idea: "A chain of cause and effect with evidence. At least one step shows how people found this out: who measured or observed what, and what the result showed. Use units and round numbers. Go one layer deeper than a book for a child of 7 does.",
    terms: 8,
    labels: 5,
    older: true,
  };
}

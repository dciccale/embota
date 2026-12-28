import type { Order } from "./index";
import type { Notes } from "./plan";

// A small finished plan for the tests. It uses no paid service.
export const order: Order = {
  request: "¿De qué está hecho todo?",
  age: 11,
  language: "es",
  pages: 4,
  style: "Colored pencil",
};
const text = {
  title: "Dentro del átomo",
  spreads: [1, 2, 3, 4].map((n) => ({
    heading: `Página ${n}`,
    body: "Todo está hecho de átomos. En el núcleo hay protones y neutrones, y alrededor hay electrones. El número de protones decide el elemento.",
    aside: n === 2 ? "El H₂O tiene tres átomos." : null,
    factIds: ["f1"],
  })),
  words: [
    { word: "neutrón", meaning: "Partícula del núcleo sin carga." },
    { word: "protón", meaning: "Partícula del núcleo con carga positiva." },
  ],
  tryIt: {
    title: "Mira una gota",
    need: ["Un vaso de agua"],
    steps: ["Llena el vaso.", "Añade una gota de colorante."],
    why: "El color se reparte.",
    factIds: ["f2"],
  },
};
const scene = {
  kind: "close-up" as const,
  scene:
    "Very near view of one atom in soft daylight. A small round nucleus of red and blue balls is in the middle, and a wide pale violet cloud fills the canvas around it.",
  mustShow: ["A nucleus"],
  mustNotShow: [],
  labels: [],
  enlarged: false,
  diagram: null,
};
export const notes: Notes = {
  intake: {
    safe: true,
    question: "¿De qué está hecho todo?",
    fields: ["chemistry"],
    form: "explorer",
    goals: ["Explain atoms", "Explain nuclei"],
    terms: ["neutrón", "elemento"],
    careful: [],
    falsePremise: null,
    researchQuestions: ["a", "b", "c", "d"],
  },
  research: {
    text: "Notes",
    pages: [{ url: "https://www.example.org/atoms", title: "Atoms" }],
  },
  dossier: {
    facts: [1, 2, 3, 4, 5, 6].map((n) => ({
      id: `f${n}`,
      statement: "Atoms have a nucleus.",
      certainty: "established",
      sourceUrls: ["https://www.example.org/atoms"],
    })),
    misconceptions: [],
    pictureRules: ["a", "b", "c"],
  },
  spine: {
    moment: "A drop",
    answer: "Atoms",
    comparison: "A hair",
    surprise: "Empty",
    chain: [],
  },
  draft: text,
  edit: text,
  check: { book: text, rounds: [[]] },
  visuals: {
    guide: null,
    visuals: [
      {
        ...scene,
        labels: [{ word: "núcleo", points: "the ball in the middle" }],
      },
      {
        ...scene,
        diagram: {
          kind: "count",
          parts: [
            {
              word: "protón",
              design: "red ball",
              size: 1,
              glows: false,
              placeInNext: null,
            },
            {
              word: "neutrón",
              design: "blue ball",
              size: 1,
              glows: false,
              placeInNext: null,
            },
          ],
          groups: [
            { word: "núcleo de hidrógeno", counts: [1, 0] },
            { word: "núcleo de carbono", counts: [6, 6] },
          ],
          backdrop: "Pale paper",
        },
      },
      scene,
      scene,
    ],
  },
  look: {
    mood: "Clear morning light",
    paper: "#f6f1e6",
    accent: "#1f4a5c",
    models: [{ name: "Atom", design: "A soft cloud" }],
    cover: "A glass of water",
  },
};

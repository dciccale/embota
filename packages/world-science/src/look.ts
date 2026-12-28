import type { WritingStep } from "./index";

// The people of this world and the first ideas for a parent. Safe for the browser.
export const team = [
  ["otter", "Researcher", "Sources & facts"],
  ["elephant", "Explainer", "Ideas & words"],
  ["tortoise", "Fact checker", "Every page twice"],
  ["chameleon", "Illustrator", "Pictures & diagrams"],
] as const;
export type Member = (typeof team)[number][0];
export const leads: Record<WritingStep, Member> = {
  intake: "elephant",
  research: "otter",
  dossier: "otter",
  spine: "elephant",
  draft: "elephant",
  edit: "elephant",
  check: "tortoise",
  visuals: "chameleon",
  look: "chameleon",
};
type Texts = Record<"en" | "es", string>;
export const ideas: { field: Texts; questions: Texts[] }[] = [
  {
    field: { en: "Space", es: "El espacio" },
    questions: [
      { en: "What is a black hole?", es: "¿Qué es un agujero negro?" },
      { en: "Why does the Moon change?", es: "¿Por qué cambia la Luna?" },
      {
        en: "Why don’t the planets fall into the Sun?",
        es: "¿Por qué los planetas no se caen al Sol?",
      },
    ],
  },
  {
    field: { en: "My body", es: "Mi cuerpo" },
    questions: [
      { en: "Why do we need to sleep?", es: "¿Por qué necesitamos dormir?" },
      {
        en: "What does my body do with food?",
        es: "¿Qué hace mi cuerpo con la comida?",
      },
      {
        en: "Why do I get a fever when I am ill?",
        es: "¿Por qué tengo fiebre cuando estoy malo?",
      },
    ],
  },
  {
    field: { en: "Animals & plants", es: "Animales y plantas" },
    questions: [
      {
        en: "How does a caterpillar become a butterfly?",
        es: "¿Cómo se convierte una oruga en mariposa?",
      },
      {
        en: "How do fish breathe under water?",
        es: "¿Cómo respiran los peces bajo el agua?",
      },
      {
        en: "What do plants eat?",
        es: "¿Qué comen las plantas?",
      },
    ],
  },
  {
    field: { en: "The Earth", es: "La Tierra" },
    questions: [
      {
        en: "Why do volcanoes erupt?",
        es: "¿Por qué entran en erupción los volcanes?",
      },
      { en: "Where does rain come from?", es: "¿De dónde viene la lluvia?" },
      {
        en: "Why did the dinosaurs disappear?",
        es: "¿Por qué desaparecieron los dinosaurios?",
      },
    ],
  },
  {
    field: { en: "Matter & energy", es: "Materia y energía" },
    questions: [
      { en: "What is everything made of?", es: "¿De qué está hecho todo?" },
      {
        en: "Why does ice float?",
        es: "¿Por qué flota el hielo?",
      },
      {
        en: "What makes a rainbow?",
        es: "¿Cómo se forma un arcoíris?",
      },
    ],
  },
  {
    field: { en: "Machines & numbers", es: "Máquinas y números" },
    questions: [
      {
        en: "How does a plane stay in the air?",
        es: "¿Cómo se mantiene un avión en el aire?",
      },
      {
        en: "How does a computer count with only 0 and 1?",
        es: "¿Cómo cuenta un ordenador solo con 0 y 1?",
      },
      { en: "Do numbers ever end?", es: "¿Se acaban los números?" },
    ],
  },
];

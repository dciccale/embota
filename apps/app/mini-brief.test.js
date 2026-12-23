import { expect, test } from "bun:test";
import {
  bookDraft,
  editorDraft,
  miniAnswers,
  miniBrief,
} from "./components/mini-brief";

const answers = {
  idea: "A fox returns a star.",
  language: "fr",
  age: "5",
  style: "Watercolor",
  name: "Nilo, a fox",
  looks: "",
  friend: "",
};

test("Mini adapts to the reader without assigning an age to the character", () => {
  for (const lang of ["en", "es"]) {
    const younger = miniBrief(answers, lang);
    const older = miniBrief({ ...answers, age: "8" }, lang);
    expect(younger.ageGroup).toBe(5);
    expect(older).toEqual({ ...younger, ageGroup: 8 });
    expect(younger.language).toBe("fr");
    expect(younger.userPrompt).not.toContain("5");
  }
});

test("Mini restores a solo character and omits blank details", () => {
  const saved = miniAnswers.parse({ ...answers, friend: "  " });
  expect(miniBrief(saved, "en").userPrompt).toBe(
    "Story: A fox returns a star.\nMain character: Nilo, a fox",
  );
  for (const invalid of [{ idea: " " }, { name: "" }, { age: "9" }]) {
    expect(miniAnswers.safeParse({ ...answers, ...invalid }).success).toBe(
      false,
    );
  }
});

test("Mini keeps character details when provided", () => {
  const details = { ...answers, looks: "Pañuelo azul", friend: "Luz" };
  const brief = miniBrief(details, "es");
  expect(brief.userPrompt).toContain("Aspecto: Pañuelo azul");
  expect(brief.userPrompt).toContain("Compañía: Luz");
});

test("an editor draft can hold a manuscript without a Mini character", () => {
  const idea = "A".repeat(24000);
  const draft = bookDraft.parse({ ...answers, name: "", idea });
  expect(draft.idea).toBe(idea);
  expect(bookDraft.safeParse({ ...draft, idea: `${idea}!` }).success).toBe(
    false,
  );
  expect(miniAnswers.safeParse({ ...answers, idea }).success).toBe(false);
  expect(
    miniAnswers.safeParse({ ...answers, idea: idea.slice(0, 1200) }).success,
  ).toBe(true);
});

test("only the editor restores page settings after sign-in", () => {
  const layout = {
    targetPageCount: 17,
    aspectRatio: "portrait",
    composition: "comic",
    keepNarration: true,
  };
  const draft = { ...answers, layout };
  expect(editorDraft.parse(draft)).toEqual(draft);
  expect(miniAnswers.parse(draft)).toEqual(answers);
  expect(
    editorDraft.safeParse({
      ...draft,
      layout: { ...layout, targetPageCount: 0 },
    }).success,
  ).toBe(false);
});

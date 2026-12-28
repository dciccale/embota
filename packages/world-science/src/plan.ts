import { z } from "zod";
import { diagramSchema } from "./diagram";
import { fieldNames } from "./handbook";

// Finished books keep these notes, and a new picture reads them again.
// A change here must still accept the notes of older books.
const text = z.string().trim().min(1);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const intakeSchema = z.object({
  safe: z.boolean(),
  question: text
    .max(400)
    .describe(
      "The one question the book answers, in the child's words and language",
    ),
  fields: z.array(z.enum(fieldNames)).min(1).max(3),
  form: z.enum(["explorer", "explainer"]),
  goals: z
    .array(text.max(400))
    .min(2)
    .max(4)
    .describe("What the child can explain afterwards"),
  terms: z
    .array(text.max(60))
    .min(1)
    .max(10)
    .describe(
      "The correct scientific words that a child of this age needs for the answer, in the language of the book, singular. Never a paraphrase",
    ),
  careful: z
    .array(text.max(400))
    .max(4)
    .describe("Sensitive, disputed or often misunderstood points"),
  falsePremise: z
    .string()
    .max(600)
    .nullable()
    .describe("What the request believes that is not true"),
  researchQuestions: z.array(text.max(400)).min(4).max(8),
});
export const researchSchema = z.object({
  text: z.string(),
  pages: z.array(z.object({ url: z.string(), title: z.string() })),
});
export const factsSchema = z.object({
  facts: z
    .array(
      z.object({
        id: z.string().regex(/^f\d{1,2}$/),
        statement: text.max(800),
        certainty: z.enum(["established", "estimate", "open"]),
        sourceUrls: z.array(z.string()).min(1).max(3),
      }),
    )
    .min(6)
    .max(24),
  misconceptions: z
    .array(z.object({ wrong: text.max(400), right: text.max(600) }))
    .max(5),
  pictureRules: z
    .array(text.max(500))
    .min(3)
    .max(10)
    .describe(
      "What any drawing of this topic must get right. Only things that a painter can paint: never ask for a label, a note or other writing",
    ),
});
export const spineSchema = z.object({
  moment: text
    .max(600)
    .describe(
      "The real moment that starts the question: a place, an object, something the child does",
    ),
  answer: text
    .max(600)
    .describe(
      "The whole answer in two sentences that a child could say to a friend",
    ),
  comparison: text
    .max(600)
    .describe(
      "One familiar thing that explains the core, and where it stops being true",
    ),
  surprise: text
    .max(600)
    .describe("The fact that makes the child look up from the page"),
  chain: z.array(
    z.object({
      says: text.max(600),
      because: text.max(480).describe("How it follows from the step before"),
      happens: text
        .max(480)
        .describe(
          "One concrete thing that happens on this spread and that the child can see, do, hear or feel. Something moves, falls, breaks, burns or changes. Never a definition",
        ),
      factIds: z.array(z.string()),
    }),
  ),
});
export const pageTextSchema = z.object({
  heading: text.max(120),
  body: text.max(1600),
  aside: z
    .string()
    .max(300)
    .nullable()
    .describe("One surprising extra, or null"),
  factIds: z.array(z.string()),
});
export const textSchema = z.object({
  title: text.max(90),
  spreads: z.array(pageTextSchema),
  words: z
    .array(z.object({ word: text.max(60), meaning: text.max(320) }))
    .min(2)
    .max(8),
  tryIt: z.object({
    title: text.max(120),
    need: z.array(text.max(120)).min(1).max(6),
    steps: z.array(text.max(340)).min(2).max(5),
    why: text.max(520),
    factIds: z.array(z.string()),
  }),
});
export type Text = z.output<typeof textSchema>;
export const problemSchema = z.object({
  where: z
    .number()
    .int()
    .min(0)
    .describe("Spread number from 1, or 0 for the title, experiment and words"),
  quote: z.string().max(300),
  kind: z.enum([
    "wrong",
    "not-in-file",
    "misleading",
    "contradiction",
    "too-certain",
    "unsafe",
    "level",
    "dull",
    "picture",
  ]),
  fix: z.string().max(400),
});
export type Problem = z.output<typeof problemSchema>;
export const checkedSchema = z.object({
  book: textSchema,
  rounds: z.array(z.array(problemSchema)),
});
export const visualSchema = z.object({
  kind: z.enum(["moment", "close-up", "cutaway", "side-by-side", "wide-view"]),
  scene: text
    .min(120)
    .max(2200)
    .describe(
      "English. Viewpoint, light, scale, what is in front and behind, and what is happening at this instant",
    ),
  mustShow: z.array(text.max(400)).min(1).max(5),
  mustNotShow: z.array(text.max(400)).max(5),
  labels: z
    .array(
      z.object({
        word: text.max(52).describe("In the language of the book"),
        points: text
          .max(400)
          .describe(
            "English: the exact visible part, so another person can point to it",
          ),
      }),
    )
    .max(5),
  enlarged: z
    .boolean()
    .describe(
      "True if the scene shows things together at sizes that are far from real, such as a virus beside a nose. Code then prints that it is not to scale",
    ),
  diagram: diagramSchema.nullable(),
});
export const visualsSchema = z.object({
  guide: z.string().max(300).nullable(),
  visuals: z.array(visualSchema),
});
export const lookSchema = z.object({
  mood: text
    .max(600)
    .describe("Light, contrast and colours. Never the drawing technique"),
  paper: hex.describe("Background of the text area"),
  accent: hex.describe("Headings and labels, strong contrast with paper"),
  models: z
    .array(z.object({ name: text.max(120), design: text.max(1000) }))
    .min(1)
    .max(5)
    .describe(
      "Everything that comes back on several pages and must look the same",
    ),
  cover: text.max(1400),
});
// What each step saves. The backend stores it and never reads it.
export const notesSchema = z.object({
  intake: intakeSchema,
  research: researchSchema,
  dossier: factsSchema,
  spine: spineSchema,
  draft: textSchema,
  edit: textSchema,
  check: checkedSchema,
  visuals: visualsSchema,
  look: lookSchema,
});
export type Notes = z.output<typeof notesSchema>;
// The text after the changes of a parent. The notes of the engine never change.
export const editedSchema = z.object({ text: textSchema.optional() });
export type Spread = z.output<typeof pageTextSchema> &
  z.output<typeof visualSchema>;

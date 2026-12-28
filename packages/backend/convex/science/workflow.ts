import { writingSteps } from "@embota/world-science";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { all, workflow } from "../jobs";
import { workflowScope } from "../schema";
import { run, unsuitable } from "./books";

// Wait about 5, 20 and 80 seconds to outlast short provider outages.
const patient = { retry: { maxAttempts: 4, initialBackoffMs: 5000, base: 4 } };

export const book = workflow
  .define({ args: workflowScope })
  .handler(async (step, a): Promise<void> => {
    const base = { ...a, workflowId: step.workflowId };
    for (const name of writingSteps) {
      const suitable = await step.runAction(
        internal.science.render.writeStep,
        { ...base, name },
        patient,
      );
      if (!suitable) throw Error(unsuitable);
    }
    const pictures = await step.runAction(
      internal.science.render.planPictures,
      base,
      { retry: true },
    );
    const paint = (picture: string) =>
      step.runWorkflow(internal.science.workflow.picture, { ...base, picture });
    // The other pictures copy the models of the sheet.
    await paint("sheet");
    await all([
      paint("cover"),
      ...pictures.pages.map((ids, i) =>
        step.runWorkflow(internal.science.workflow.page, {
          ...base,
          page: i + 1,
          pictures: ids,
        }),
      ),
    ]);
    await step.runAction(internal.science.render.makePdf, base, {
      retry: true,
    });
  });
// Parallel branches with several steps wait for each other in one workflow.
// So each picture and each page has its own.
export const picture = workflow
  .define({
    args: { ...run, picture: v.string(), most: v.optional(v.number()) },
  })
  .handler(async (step, a): Promise<void> => {
    const { most, ...base } = a;
    for (;;) {
      const round = await step.runAction(
        internal.science.render.judge,
        { ...base, most },
        patient,
      );
      if (round === null) return;
      const { picture, ...scope } = base;
      await step.runWorkflow(internal.pictures.draw, {
        ...scope,
        task: { kind: "science", picture, round },
        operation: `${a.workflowId}-paint-${picture}-${round}`,
      });
    }
  });
export const page = workflow
  .define({
    args: { ...run, page: v.number(), pictures: v.array(v.string()) },
  })
  .handler(async (step, a): Promise<void> => {
    const { page, pictures, ...base } = a;
    const paint = (most?: number) =>
      all(
        pictures.map((picture) =>
          step.runWorkflow(internal.science.workflow.picture, {
            ...base,
            picture,
            most,
          }),
        ),
      );
    const finish = () =>
      step.runAction(
        internal.science.render.finishPage,
        { ...base, page },
        patient,
      );
    await paint();
    const most = await finish();
    // The last reader found a false picture. Paint it once more.
    if (most !== null) {
      await paint(most);
      await finish();
    }
  });
// A parent asks for another picture, or goes back to an earlier one.
export const change = workflow
  .define({
    args: {
      ...workflowScope,
      page: v.number(),
      picture: v.string(),
      // Set for a new painting.
      round: v.optional(v.number()),
      note: v.optional(v.string()),
    },
  })
  .handler(async (step, a): Promise<void> => {
    const { page, picture, round, note, ...scope } = a;
    const base = { ...scope, workflowId: step.workflowId };
    if (round !== undefined) {
      await step.runWorkflow(internal.pictures.draw, {
        ...base,
        task: { kind: "science", picture, round, asked: true, note },
        operation: `${step.workflowId}-paint-${picture}-${round}`,
      });
      await step.runAction(
        internal.science.render.judge,
        { ...base, picture, most: 0 },
        patient,
      );
      await step.runMutation(internal.science.edits.accept, {
        ...base,
        picture,
      });
    }
    if (page)
      await step.runAction(
        internal.science.render.finishPage,
        { ...base, page },
        patient,
      );
  });
export const pdf = workflow
  .define({ args: workflowScope })
  .handler(async (step, a): Promise<void> => {
    await step.runAction(
      internal.science.render.makePdf,
      { ...a, workflowId: step.workflowId },
      { retry: true },
    );
  });

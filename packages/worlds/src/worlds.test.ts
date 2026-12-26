import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import type { Charter } from "@embota/press";

const generateText = mock();
const sdk = { ...(await import("ai")) };
mock.module("ai", () => ({ ...sdk, generateText }));
const { charters, decide, direct } = await import("./front-desk");
const { worldIds, worldOf } = await import("./index");
beforeEach(() => {
  generateText.mockReset();
});
afterAll(() => {
  mock.module("ai", () => sdk);
});

test("every world has a charter, and older books are stories", () => {
  expect(Object.keys(charters)).toEqual([...worldIds]);
  expect(worldOf({})).toBe("stories");
  expect(worldOf({ world: "science" })).toBe("science");
});
test("the parent chooses only between two different worlds", () => {
  const houses = ["science", "stories"];
  expect(decide({ decision: "one house", houses })).toEqual({
    kind: "world",
    world: "science",
  });
  expect(decide({ decision: "parent chooses", houses })).toEqual({
    kind: "ask",
    worlds: ["science", "stories"],
  });
  expect(
    decide({ decision: "parent chooses", houses: ["science", "science"] }),
  ).toEqual({ kind: "world", world: "science" });
  expect(decide({ decision: "no house", houses })).toEqual({ kind: "none" });
  expect(decide({ decision: "one house", houses: [] })).toEqual({
    kind: "none",
  });
});
test("a new world needs only a charter", async () => {
  const money: Charter = {
    name: "Embota Money",
    promise: "The child can make one small money decision.",
    covers: ["Earning, saving and spending"],
    leavesToOthers: [],
  };
  generateText.mockResolvedValue({
    output: {
      reason: "Saving",
      decision: "one house",
      houses: ["money"],
    },
    usage: { inputTokens: 100, outputTokens: 100 },
  });
  const { value, usage } = await direct("Why save?", { ...charters, money });
  expect(value).toEqual({ kind: "world", world: "money" });
  expect(usage.costMicros).toBe(60);
  const [{ prompt }] = generateText.mock.calls[0] ?? [];
  expect(prompt).toContain("Embota Money");
  expect(prompt).toContain("Why save?");
});

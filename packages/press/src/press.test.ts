import { expect, test } from "bun:test";
import { APICallError } from "ai";
import { isBusy } from "./ai";
import { estimate, models } from "./index";

test("model estimates", () => {
  expect(estimate(models.text, 100, 100).costMicros).toBe(60);
  expect(estimate(models.final, 0, 0, 1).costMicros).toBe(70000);
});
test("only a full image service counts as busy", () => {
  const error = (statusCode: number) =>
    new APICallError({
      message: "Resource exhausted",
      url: "https://example.com",
      requestBodyValues: {},
      statusCode,
    });
  expect([429, 503, 400].map((code) => isBusy(error(code)))).toEqual([
    true,
    true,
    false,
  ]);
  expect(isBusy(Error("429"))).toBe(false);
});

import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pageFiles } from "./make-pdf";

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "embota-"));
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function story(prompt: string, ...args: string[]) {
  return Bun.spawnSync(
    [
      process.execPath,
      "--no-env-file",
      join(import.meta.dir, "index.ts"),
      prompt,
      ...args,
    ],
    {
      cwd: directory,
      env: {
        OPENAI_API_KEY: "offline",
        OPENAI_BASE_URL: "http://127.0.0.1:1/v1",
        EMBOTA_OUTPUT_DIR: directory,
      },
    },
  );
}
test("validates the composition before contacting a provider", () => {
  const result = story("A dragon", "--composition", "invalid");
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("composition");
});

test("refuses a different prompt without overwriting an existing story", async () => {
  const path = join(directory, "prompt.txt");
  await Bun.write(path, "First story");
  const result = story("Second story");
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("different story");
  expect(await Bun.file(path).text()).toBe("First story");
});

test("resumes a saved story without generating new pages", async () => {
  const example = join(import.meta.dir, "../../../examples/dandy-the-dragon");
  for (const name of [
    "prompt.txt",
    "narration.txt",
    "outline.json",
    "style.json",
  ]) {
    copyFileSync(join(example, name), join(directory, name));
  }
  mkdirSync(join(directory, "assets"));
  for (let i = 1; i <= 8; i++) {
    writeFileSync(join(directory, "assets", `page-${i}.png`), "cached");
  }
  const prompt = await Bun.file(join(directory, "prompt.txt")).text();
  const result = story(prompt);
  expect(result.exitCode, result.stderr.toString()).toBe(0);
  expect(await Bun.file(join(directory, "images.json")).json()).toHaveLength(8);
  expect(
    await Bun.file(join(directory, "story-package.json")).json(),
  ).toMatchObject({ userPrompt: prompt.trim() });
});

test("orders PDF pages numerically and ignores unrelated PNGs", () => {
  for (const name of [
    "page-10.png",
    "page-2.png",
    "cover.png",
    "page-draft.png",
  ]) {
    writeFileSync(join(directory, name), "");
  }
  expect(pageFiles(directory)).toEqual([
    join(directory, "page-2.png"),
    join(directory, "page-10.png"),
  ]);
});

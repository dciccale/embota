import { existsSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
export const OUTPUT_DIR = process.env.EMBOTA_OUTPUT_DIR || "output/v2";
export const ASSETS_DIR = join(OUTPUT_DIR, "assets");
export const path = (name: string) => join(OUTPUT_DIR, name);
export function art(stem: string) {
  return ["png", "jpg"]
    .map((ext) => join(ASSETS_DIR, stem + "." + ext))
    .find((f) => existsSync(f));
}
export async function saveArt(
  stem: string,
  result: { type: string; value: Uint8Array },
) {
  const previous = art(stem);
  const target = join(ASSETS_DIR, stem + "." + result.type);
  await Bun.write(target + ".part", result.value);
  renameSync(target + ".part", target);
  if (previous && previous !== target) rmSync(previous);
  return target;
}
export function bytes(file: string | undefined) {
  if (!file) throw Error("Missing required artwork");
  return Bun.file(file).bytes();
}
export async function json(name: string, data: unknown) {
  await Bun.write(path(name), JSON.stringify(data, null, 2));
}

import { join } from "node:path";

export const OUTPUT_DIR = process.env.EMBOTA_OUTPUT_DIR || "output";
export const ASSETS_DIR = join(OUTPUT_DIR, "assets");

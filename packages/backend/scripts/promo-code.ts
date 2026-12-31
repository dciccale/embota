import { randomInt } from "node:crypto";

// Unambiguous uppercase alphanumeric alphabet (excludes 0, O, 1, I).
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function normalizeName(input: string) {
  const cleaned = input
    .normalize("NFKD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replaceAll(/[^A-Z0-9]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");
  if (!cleaned) throw Error(`Invalid name: ${input}`);
  return cleaned;
}

export function generatePromoCode(name: string, length = 4) {
  const label = normalizeName(name);
  let token = "";
  for (let i = 0; i < length; i++)
    token += alphabet[randomInt(0, alphabet.length)];
  return `EMBOTA-${token}-${label}`;
}

if (import.meta.main) {
  const names = process.argv.slice(2);
  if (!names.length) {
    console.error("Usage: bun run promo:code <name> [name...]");
    process.exit(1);
  }
  for (const name of names) console.log(generatePromoCode(name));
}

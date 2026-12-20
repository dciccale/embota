import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-static";

export async function GET() {
  const pdf = await readFile(
    join(
      process.cwd(),
      "../../examples/dandy-the-dragon/assets/dandy-the-dragon.pdf",
    ),
  );
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="dandy-the-dragon.pdf"',
    },
  });
}

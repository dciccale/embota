import { isBusy } from "@embota/press/ai";
import type { Infer } from "convex/values";
import { copyKey, type Size, sizes } from "./artwork";
import { internal } from "./convex/_generated/api";
import type { Doc } from "./convex/_generated/dataModel";
import type { ActionCtx } from "./convex/_generated/server";
import type { attempt, outcome as pictureOutcome } from "./convex/pictures";
import type { format } from "./convex/schema";
import type { storage } from "./convex/storage";

// Every world uses these. They run in Node actions only.
// The studio shows the original when a copy is missing, so a failure is not fatal.
export async function addCopies(
  store: ReturnType<typeof storage>,
  key: string,
  bytes?: Uint8Array,
) {
  try {
    // Load the native library here so that a load error cannot stop generation.
    const { default: sharp } = await import("sharp");
    const original = bytes ?? (await store.read(key));
    const copy = async (size: Size) =>
      store.put(
        copyKey(key, size),
        await sharp(original)
          .resize({
            width: sizes[size],
            height: sizes[size],
            fit: "inside",
            withoutEnlargement: true,
          })
          .flatten({ background: "#ffffff" })
          .jpeg({ quality: 80, mozjpeg: true })
          .toBuffer(),
      );
    await Promise.all([copy("small"), copy("view")]);
  } catch (error) {
    console.error("Could not save smaller copies", {
      key,
      error: error instanceof Error ? error.name : "Unknown",
    });
  }
}
type Attempt = { [K in keyof typeof attempt]: Infer<(typeof attempt)[K]> };
type Picture = Pick<
  Doc<"pictures">,
  "bookId" | "workspaceId" | "actorId" | "workflowId" | "operation" | "task"
>;
// Draw one picture from the line and report the outcome.
export async function drawFromLine(
  ctx: ActionCtx,
  a: Attempt,
  draw: (picture: Picture) => Promise<void>,
): Promise<void> {
  const picture: Picture | null = await ctx.runQuery(
    internal.pictures.current,
    a,
  );
  if (!picture) return;
  let outcome: Infer<typeof pictureOutcome> = { kind: "drawn" };
  try {
    await draw(picture);
  } catch (error) {
    if (isBusy(error)) outcome = { kind: "busy" };
    else {
      console.error("Could not draw a picture", {
        bookId: picture.bookId,
        task: picture.task.kind,
        error: error instanceof Error ? error.name : "Unknown",
      });
      outcome = { kind: "failed", error: "Picture generation failed." };
    }
  }
  await ctx.runMutation(internal.pictures.settle, { ...a, outcome });
}
async function compressJpeg(
  bytes: Uint8Array,
  options: { maxSide?: number; quality: number },
): Promise<Uint8Array> {
  try {
    const { default: sharp } = await import("sharp");
    let pipeline = sharp(bytes);
    if (options.maxSide)
      pipeline = pipeline.resize({
        width: options.maxSide,
        height: options.maxSide,
        fit: "inside",
        withoutEnlargement: true,
      });
    const encoded = new Uint8Array(
      await pipeline
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: options.quality, mozjpeg: true })
        .toBuffer(),
    );
    return encoded.length < bytes.length ? encoded : bytes;
  } catch (error) {
    console.error("Could not compress PDF artwork", {
      error: error instanceof Error ? error.name : "Unknown",
    });
    return bytes;
  }
}
export async function readForPdf(
  store: ReturnType<typeof storage>,
  key: string,
  pdfFormat: Infer<typeof format>,
): Promise<Uint8Array> {
  if (pdfFormat === "digital") {
    try {
      const view = await store.read(copyKey(key, "view"));
      if (view && view.length > 0) return view;
    } catch {
      // Older books or failed thumbnail jobs may lack a view copy; compress original.
    }
    const original = await store.read(key);
    return compressJpeg(original, { maxSide: sizes.view, quality: 80 });
  }
  const original = await store.read(key);
  return compressJpeg(original, { quality: 90 });
}

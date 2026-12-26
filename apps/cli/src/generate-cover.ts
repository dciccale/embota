import { illustrate } from "@embota/press/ai";
import { bibleSchema, briefSchema, coverPrompt } from "@embota/world-stories";
import { inspect } from "@embota/world-stories/ai";
import { art, bytes, json, path, saveArt } from "./paths";
export async function cover() {
  const bible = bibleSchema.parse(await Bun.file(path("style.json")).json());
  const brief = briefSchema.parse(await Bun.file(path("brief.json")).json());
  const sheet = await bytes(art("sheet"));
  const image = await illustrate({
    tier: "final",
    aspectRatio: brief.aspectRatio,
    images: [sheet],
    prompt: coverPrompt(bible, brief.aspectRatio),
  });
  const previous = art("cover");
  if (previous)
    await Bun.write(
      path("versions/cover-" + Date.now() + "." + previous.split(".").pop()),
      await bytes(previous),
    );
  await saveArt("cover", image);
  await json(
    "cover-qa.json",
    await inspect(bible.coverSpec, [sheet, image.value]),
  );
}
if (import.meta.main) await cover();

import { expect, test } from "bun:test";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConfirmationProvider } from "./components/confirmation";
import { Proof, Spreads } from "./components/spreads";

const page = {
  _id: "first",
  pageNumber: 1,
  layout: "single",
  vignettes: [
    {
      vignetteId: "panel",
      speaker: null,
      bubblePosition: null,
      bubbleText: "Into the woods.",
      narrationGoal: "Start the journey",
      imageryPrompt: "A forest",
      charactersPresent: [],
    },
  ],
};
const version = { imageKey: "forest", width: 750, height: 1000, qaIssues: [] };

// Server rendering captures the first frame, before the effect signs the URLs.
async function firstFrame(illustration) {
  const client = new ConvexReactClient("https://test.convex.cloud");
  try {
    const spreads = createElement(Spreads, {
      book: {
        _id: "book",
        status: illustration ? "ready" : "awaiting_storyboard_approval",
        aspectRatio: "portrait",
        revision: 1,
      },
      characters: [],
      latest: { revision: 1, pdfKey: "book.pdf", format: "digital" },
      pages: [{ ...page, version: illustration }],
    });
    return renderToStaticMarkup(
      createElement(
        ConvexProvider,
        { client },
        createElement(ConfirmationProvider, null, spreads),
      ),
    );
  } finally {
    await client.close();
  }
}

test("the editor reserves the illustrated page and download before signing", async () => {
  const html = await firstFrame(version);
  expect(html).toContain("aspect-ratio:0.75");
  expect(html).toContain("Loading illustration");
  expect(html).not.toContain("sketch-page");
  expect(html).toContain("Download digital PDF");
  expect(html).toContain('aria-disabled="true"');
});

test("a signed URL starts loading the image without showing captions", () => {
  const html = renderToStaticMarkup(
    createElement(Proof, { scene: page, version, image: { url: "/art.jpg" } }),
  );
  expect(html).toContain('src="/art.jpg"');
  expect(html).toContain('loading="eager"');
  expect(html).toContain("Loading illustration");
  expect(html).not.toContain("Into the woods.");
});

test("an unillustrated storyboard still opens with its sketch and text", async () => {
  const html = await firstFrame(null);
  expect(html).toContain("sketch-page");
  expect(html).toContain("Into the woods.");
  expect(html).not.toContain("Loading illustration");
});

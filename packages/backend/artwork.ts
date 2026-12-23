// Smaller copies of each picture for the studio and digital PDFs. Print PDFs and image models use the original.
export const sizes = { small: 640, view: 1600 } as const;
export type Size = keyof typeof sizes;
export const copyKey = (key: string, size: Size) => key + "." + size + ".jpg";
// Shown to the author and sent to the illustrator.
export const sideBands =
  "layout: The picture stops before the left and right edges and leaves empty side bands. Paint the scene across the full width, up to all four edges.";
export const coveredFace = (panel: number) =>
  `layout: Panel ${panel + 1}: The caption hides a character's eyes. Make the characters smaller and move them down, so that the upper third of the panel shows only scenery.`;

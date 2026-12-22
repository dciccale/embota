// Smaller copies of each picture for the studio and digital PDFs. Print PDFs and image models use the original.
export const sizes = { small: 640, view: 1600 } as const;
export type Size = keyof typeof sizes;
export const copyKey = (key: string, size: Size) => key + "." + size + ".jpg";

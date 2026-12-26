// Each kind of book is a world with its own package. Safe for the browser.
export const worldIds = ["stories", "science"] as const;
export type WorldId = (typeof worldIds)[number];
// Books from before the worlds have no value.
export function worldOf(book: { world?: WorldId }): WorldId {
  return book.world ?? "stories";
}

import { type WorldId, worldIds } from "@embota/worlds";

// The world that this person used last. The server reads it to show the right look at once.
export const worldCookie = "embota-world";
export function readWorld(value: string | undefined): WorldId {
  return worldIds.find((id) => id === value) ?? "stories";
}

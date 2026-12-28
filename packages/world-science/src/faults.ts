// How bad a fault is. A false fact is worse than a stray spot.
export type Fault = { text: string; weight: number };
export const weights = {
  // Nobody may see this picture, or the page cannot be built from it.
  unusable: 100,
  science: 10,
  lettering: 5,
  frame: 5,
  model: 1,
};
export const total = (faults: Fault[] = []) =>
  faults.reduce((n, f) => n + f.weight, 0);
export const isUsable = (picture: { faults?: Fault[] }) =>
  !!picture.faults?.every((f) => f.weight < weights.unusable);
// The picture that the parent chose last. If not, the one with the smallest faults.
// The newest one wins a draw. A picture that nobody may see never wins.
export function best<T extends { faults?: Fault[]; picked?: number }>(
  pictures: T[],
) {
  let found: T | undefined;
  for (const p of pictures) {
    if (!isUsable(p)) continue;
    const later = (p.picked ?? 0) - (found?.picked ?? 0);
    if (!found || later > 0) found = p;
    else if (!later && total(p.faults) <= total(found.faults)) found = p;
  }
  return found;
}

export function shouldAnimateReaction(
  previousCount: number,
  nextCount: number,
) {
  return nextCount > previousCount;
}

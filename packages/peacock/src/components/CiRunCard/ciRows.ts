/**
 * Which of a card's job rows show: the first `shown` until expanded, the rest
 * counted; once expanded, `foldable` when folding would hide any.
 */
export function foldCiRows(
  total: number,
  shown: number,
  expanded: boolean,
): { visible: number; hidden: number; foldable: boolean } {
  const capped = Math.min(total, Math.max(0, shown));
  if (expanded) {
    return { visible: total, hidden: 0, foldable: capped < total };
  }

  return { visible: capped, hidden: total - capped, foldable: false };
}

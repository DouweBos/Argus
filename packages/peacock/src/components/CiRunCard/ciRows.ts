/** Which of a card's job rows show: the first `shown` until expanded, the rest counted. */
export function foldCiRows(
  total: number,
  shown: number,
  expanded: boolean,
): { visible: number; hidden: number } {
  if (expanded) {
    return { visible: total, hidden: 0 };
  }
  const visible = Math.min(total, Math.max(0, shown));

  return { visible, hidden: total - visible };
}

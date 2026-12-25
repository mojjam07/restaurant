type Hours = { isOpen: boolean; opensAt: string; closesAt: string; days: number[] };
export function isOpenAt(b: Hours, now = new Date()) {
  const lagos = new Date(now.getTime() + 3_600_000);
  const t = lagos.toISOString().slice(11, 16), day = lagos.getUTCDay();
  if (!b.isOpen) return false;
  if (b.opensAt < b.closesAt) return b.days.includes(day) && t >= b.opensAt && t < b.closesAt;
  return (t >= b.opensAt && b.days.includes(day)) || (t < b.closesAt && b.days.includes((day + 6) % 7));
}

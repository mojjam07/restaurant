type Line = { foodId?: unknown; qty?: number | null };
type Meal = { _id: unknown; recipe?: { ingredientId?: unknown; qty?: number | null }[] | null };
export function needed(lines: Line[], meals: Meal[]) {
  const total = new Map<string, number>();
  for (const l of lines) for (const r of meals.find((m) => String(m._id) === String(l.foodId))?.recipe ?? []) {
    const key = String(r.ingredientId);
    total.set(key, (total.get(key) ?? 0) + r.qty! * l.qty!);
  }
  return total;
}

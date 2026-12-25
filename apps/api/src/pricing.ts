type Option = { group?: string | null; name?: string | null; price?: number | null };
export function priceItem(food: { name: string; price: number; salePrice?: number | null; options: Option[] }, picks: string[]) {
  const chosen = food.options.filter((o) => picks.includes(o.name!));
  const sizes = food.options.filter((o) => o.group === "size").length;
  if (chosen.length !== new Set(picks).size || (sizes > 0 && chosen.filter((o) => o.group === "size").length !== 1)) return null;
  return { name: food.name + (chosen.length ? ` (${chosen.map((o) => o.name).join(", ")})` : ""), price: (food.salePrice && food.salePrice < food.price ? food.salePrice : food.price) + chosen.reduce((s, o) => s + o.price!, 0) };
}

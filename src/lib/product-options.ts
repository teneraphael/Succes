export type ProductAttributeInput = { name: string; values: string[] };
export type VariantInput = { combinations: Record<string, string>; price: number; stock: number };

export function variantKey(combinations: Record<string, string>) {
  return JSON.stringify(Object.entries(combinations).sort(([a], [b]) => a.localeCompare(b)));
}

export function generateCombinations(attributes: ProductAttributeInput[]) {
  let combinations: Record<string, string>[] = [{}];
  for (const { name, values } of attributes) {
    if (combinations.length * values.length > 100) throw new Error("100 variantes maximum.");
    combinations = combinations.flatMap(combo => values.map(value => ({ ...combo, [name]: value })));
  }
  return attributes.length ? combinations : [];
}

export function extractProductPrice(content: string) {
  const match = content.match(/(?:^|\n)\s*PRIX\s*:\s*([\d\s,._]+)\s*FCFA/i);
  return match ? Number(match[1].replace(/\D/g, "")) : 0;
}

export function productPrice(post: { price?: number | null; content: string }) {
  return post.price && post.price > 0 ? post.price : extractProductPrice(post.content);
}

export function productTitle(content: string) {
  return content.match(/(?:^|\n)\s*PRODUIT\s*:\s*([^\n]+)/i)?.[1].trim() || "Article DealCity";
}

export function optionsLabel(combinations: Record<string, string>) {
  return Object.entries(combinations).map(([name, value]) => `${name} : ${value}`).join(" · ");
}

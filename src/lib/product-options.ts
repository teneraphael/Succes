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

// Store the seller's minimum alongside the existing structured product header.
export const MAX_ORDER_QUANTITY = 100000;
const minimumLine = /^[ \t]*QUANTITÉ MINIMALE[ \t]*:[ \t]*(\d+)[ \t]*$/i;
const minimumLabel = /^[ \t]*QUANTITÉ MINIMALE[ \t]*:/i;
function productHeader(content: string) {
  const lines = content.split(/\r?\n/);
  const index = lines.findIndex(line => /^[ \t]*DESCRIPTION[ \t]*:/i.test(line));
  return index < 0 ? {header:lines, description:[]} : {header:lines.slice(0,index), description:lines.slice(index)};
}
export function validMinimumOrderQuantity(value: number) {
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_ORDER_QUANTITY;
}
export function minimumOrderQuantity(content: string) {
  const {header} = productHeader(content);
  const value = Number(header.find(line => minimumLine.test(line))?.match(minimumLine)?.[1] ?? 1);
  return validMinimumOrderQuantity(value) ? value : 1;
}
export function withMinimumOrderQuantity(content: string, minimum: number) {
  if (!validMinimumOrderQuantity(minimum)) throw new Error("La quantité minimale doit être un entier compris entre 1 et 100 000.");
  const {header, description} = productHeader(content);
  const clean = header.filter(line => !minimumLabel.test(line));
  while (clean.length && !clean.at(-1)?.trim()) clean.pop();
  const result = [...clean, ...(minimum > 1 ? [" QUANTITÉ MINIMALE : " + minimum] : [])];
  if (description.length) result.push("", ...description);
  return result.join("\n");
}

export function productTitle(content: string) {
  return content.match(/(?:^|\n)\s*PRODUIT\s*:\s*([^\n]+)/i)?.[1].trim() || "Article DealCity";
}

export function optionsLabel(combinations: Record<string, string>) {
  return Object.entries(combinations).map(([name, value]) => `${name} : ${value}`).join(" · ");
}

export type PublishedVariant = {
  id: string;
  combinations: unknown;
  price: number | null;
  stock: number;
};

export function publishedVariants(variants: PublishedVariant[] | null | undefined) {
  return (variants ?? []).flatMap(variant => {
    if (!variant.combinations || typeof variant.combinations !== "object" || Array.isArray(variant.combinations)) return [];
    const entries = Object.entries(variant.combinations);
    if (!entries.length || entries.some(([name, value]) => !name || typeof value !== "string" || !value) || !validExplicitVariantCombinations(Object.fromEntries(entries) as Record<string, string>)) return [];
    if (!Number.isSafeInteger(variant.stock) || variant.stock < 0) return [];
    return [{ ...variant, combinations: Object.fromEntries(entries) as Record<string, string> }];
  });
}

export function selectedPublishedVariant(variants: ReturnType<typeof publishedVariants>, selectedId?: string | null) {
  return variants.find(v => v.id === selectedId && v.stock > 0) ?? null;
}

export function publishedVariantPrice(variant: PublishedVariant, post: { price?: number | null; content: string }) {
  return variant.price ?? productPrice(post);
}

export function purchasablePublishedVariant(variant: PublishedVariant, post: { price?: number | null; content: string }) {
  const price = publishedVariantPrice(variant, post);
  return variant.stock >= minimumOrderQuantity(post.content) && Number.isSafeInteger(price) && price > 0;
}

export type VariantDraft = {
  options: { name: string; value: string }[];
  price: string;
  stock: string;
};

// A size/pointure is a value, not an attribute name. Reject the old XL: Rouge format.
export function validVariantOptionName(name: string) {
  const clean = name.trim();
  return clean.length > 0 && clean.length <= 50 &&
    !/^(?:[2-9]?X{0,4}[SLM]|[0-9]{1,3}(?:[.,][0-9]+)?)$/i.test(clean);
}

export function validExplicitVariantCombinations(combinations: Record<string, string>) {
  const entries = Object.entries(combinations);
  return entries.length > 0 && entries.length <= 5 &&
    entries.every(([name, value]) => validVariantOptionName(name) &&
      typeof value === "string" && value.trim().length > 0 && value.trim().length <= 80) &&
    new Set(entries.map(([name]) => name.trim().toLowerCase())).size === entries.length;
}

// Only actual seller-entered combinations are stored, never the Cartesian product.
export function attributesFromVariants(variants: VariantInput[]) {
  const groups = new Map<string, Set<string>>();
  for (const variant of variants) {
    for (const [name, value] of Object.entries(variant.combinations)) {
      if (!groups.has(name)) groups.set(name, new Set());
      groups.get(name)!.add(value);
    }
  }
  return Array.from(groups, ([name, values]) => ({ name, values: Array.from(values) }));
}

export function validateExplicitVariants(variants: VariantInput[]) {
  if (variants.length > 100 || variants.some(v =>
      !validExplicitVariantCombinations(v.combinations) ||
      !Number.isSafeInteger(v.price) || v.price <= 0 || v.price > 100000000 ||
      !Number.isSafeInteger(v.stock) || v.stock < 0 || v.stock > 100000000
    )) throw new Error("Chaque variante doit avoir des options valides, un prix et son propre stock.");
  const keys = variants.map(v => variantKey(Object.fromEntries(Object.entries(v.combinations).map(([k, v]) => [k.toLowerCase(), v.toLowerCase()]))));
  if (new Set(keys).size !== keys.length) throw new Error("Deux variantes identiques ne sont pas autorisées.");
  const attributes = attributesFromVariants(variants);
  if (attributes.length > 5 || attributes.some(a => a.values.length > 100) ||
      new Set(attributes.map(a => a.name.toLowerCase())).size !== attributes.length ||
      variants.reduce((sum, v) => sum + v.stock, 0) > 100000000) {
    throw new Error("Trop d'options ou stock total invalide.");
  }
  return attributes;
}

export function variantsFromDrafts(drafts: VariantDraft[]) {
  const variants = drafts.map(draft => {
    const options = draft.options.filter(o => o.value.trim() !== "");
    if (options.some(o => !validVariantOptionName(o.name)) ||
        new Set(options.map(o => o.name.trim().toLowerCase())).size !== options.length ||
        !draft.price.trim() || !draft.stock.trim()) {
      throw new Error("Renseignez les options, le prix et le stock de chaque variante.");
    }
    return {
      combinations: Object.fromEntries(options.map(o => [o.name.trim(), o.value.trim()])),
      price: Number(draft.price),
      stock: Number(draft.stock),
    };
  });
  const attributes = validateExplicitVariants(variants);
  return { variants, attributes };
}

export function variantDraftsFromPublished(variants: PublishedVariant[], fallbackPrice: number | string): VariantDraft[] {
  return variants.map(variant => ({
    options: Object.entries((variant.combinations && typeof variant.combinations === "object" && !Array.isArray(variant.combinations)) ? variant.combinations : {})
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .map(([name, value]) => ({ name, value })),
    price: String(variant.price ?? fallbackPrice),
    stock: String(variant.stock),
  }));
}

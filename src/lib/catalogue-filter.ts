import type { Prisma } from "@prisma/client";
import { POST_CATEGORIES } from "./post-categories";

export function parseVariantFilter(
  value?: string | null,
): [string, string] | null {
  try {
    const pair: unknown = JSON.parse(value ?? "null");
    return Array.isArray(pair) &&
      pair.length === 2 &&
      pair.every(
        (v) => typeof v === "string" && v.length > 0 && v.length <= 100,
      )
      ? [pair[0], pair[1]]
      : null;
  } catch {
    return null;
  }
}

export function catalogueFilters(
  params: URLSearchParams,
): Prisma.PostWhereInput {
  const category = params.get("category")?.trim();
  const product = params.get("product")?.trim().slice(0, 100);
  const variant = parseVariantFilter(params.get("variant"));
  return {
    ...(category && POST_CATEGORIES.some((c) => c === category)
      ? { category: { equals: category, mode: "insensitive" } }
      : {}),
    ...(product ? { content: { contains: product, mode: "insensitive" } } : {}),
    ...(variant
      ? {
          variants: {
            some: {
              stock: { gt: 0 },
              combinations: { path: [variant[0]], equals: variant[1] },
            },
          },
        }
      : {}),
  };
}

export function groupVariantFacets(rows: { name: string; values: string[] }[]) {
  const groups = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.name || row.name.length > 100) continue;
    if (!groups.has(row.name)) groups.set(row.name, new Set());
    for (const value of row.values)
      if (value && value.length <= 100) groups.get(row.name)!.add(value);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b, "fr"))
    .map(([name, values]) => ({
      name,
      values: [...values]
        .sort((a, b) => a.localeCompare(b, "fr"))
        .slice(0, 100),
    }));
}

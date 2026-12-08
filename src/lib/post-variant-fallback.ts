import type { Prisma } from "@prisma/client";

/**
 * A previous database schema may not contain the optional commerce tables yet.
 * Keep public catalogue reads available during the additive migration. Never retry
 * writes, transactions, unrelated database failures or the checkout itself.
 */
export const postVariantReadFallback: Prisma.Middleware = async (params, next) => {
  const read = ["findMany", "findUnique", "findFirst"].includes(params.action);
  const direct = params.model === "Post";
  const nested = params.model === "Bookmark";
  const include = direct ? params.args?.include : nested ? params.args?.include?.post?.include : undefined;
  if (!read || params.runInTransaction || !include?.attributes || !include?.variants) return next(params);

  try {
    return await next(params);
  } catch (error) {
    const e = error as { code?: string; message?: string; meta?: unknown };
    const details = `${e.message ?? ""} ${JSON.stringify(e.meta ?? {})}`;
    if (!["P2021", "P2022"].includes(e.code ?? "") || !/ProductAttribute|ProductVariant/i.test(details)) throw error;

    const { attributes: _attributes, variants: _variants, ...legacyInclude } = include;
    const args = direct ? { ...params.args, include: legacyInclude } : {
      ...params.args,
      include: { ...params.args.include, post: { ...params.args.include.post, include: legacyInclude } },
    };
    console.warn("[catalogue] Commerce variant schema unavailable; serving read-only catalogue.", e.code);
    const result = await next({ ...params, args });
    const mark = (post: any) => post == null ? post : { ...post, attributes: [], variants: [], variantsUnavailable: true };
    const map = (row: any) => nested && row ? { ...row, post: mark(row.post) } : mark(row);
    return Array.isArray(result) ? result.map(map) : map(result);
  }
};

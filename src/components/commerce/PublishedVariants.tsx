"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { cn } from "@/lib/utils";
import {
  optionsLabel,
  productPrice,
  publishedVariants,
  selectedPublishedVariant,
  type PublishedVariant,
} from "@/lib/product-options";

type VariantPost = {
  id: string;
  content: string;
  price?: number | null;
  variants?: PublishedVariant[] | null;
  variantsUnavailable?: boolean;
};

export function usePublishedVariants(post?: VariantPost | null) {
  const [selection, setSelection] = useState<{
    postId: string;
    variantId: string;
  } | null>(null);
  const variants = post?.variantsUnavailable
    ? []
    : publishedVariants(post?.variants);
  const selected = selectedPublishedVariant(
    variants,
    selection?.postId === post?.id ? selection?.variantId : null,
  );
  function select(variantId: string) {
    if (post && variants.some((v) => v.id === variantId && v.stock > 0)) {
      setSelection({ postId: post.id, variantId });
    }
  }
  return { variants, selected, select };
}

export default function PublishedVariants({
  post,
  selection,
  className,
}: {
  post: VariantPost;
  selection: ReturnType<typeof usePublishedVariants>;
  className?: string;
}) {
  const { lang } = useLanguage();
  const en = lang === "en";
  if (post.variantsUnavailable) {
    return (
      <p className={cn("text-xs text-muted-foreground", className)}>
        {en
          ? "Variant stock temporarily unavailable."
          : "Stock des variantes temporairement indisponible."}
      </p>
    );
  }
  if (!selection.variants.length) return null;

  const label = en ? "Variants and stock" : "Variantes et stocks";
  return (
    <section
      aria-label={label}
      className={cn("w-full min-w-0 space-y-1", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[10px] font-bold uppercase tracking-wide">
          {label}
        </h4>
        {selection.variants.length > 1 && (
          <span className="text-[10px] opacity-70">
            {en ? "Swipe to see more →" : "Défiler →"}
          </span>
        )}
      </div>
      <div
        className="flex flex-nowrap gap-2 overflow-x-auto overscroll-x-contain pb-1"
        role="group"
        aria-label={label}
      >
        {selection.variants.map((variant) => {
          const active = selection.selected?.id === variant.id;
          const stock = variant.stock;
          const price = variant.price ?? productPrice(post);
          return (
            <button
              key={variant.id}
              type="button"
              aria-pressed={active}
              disabled={stock === 0}
              onClick={() => selection.select(variant.id)}
              className={cn(
                "flex max-w-[260px] shrink-0 flex-col gap-1 rounded-xl border bg-background px-2.5 py-1.5 text-left text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4a90e2]",
                active
                  ? "border-[#4a90e2] ring-1 ring-inset ring-[#4a90e2]"
                  : "border-border",
                stock === 0 && "cursor-not-allowed opacity-75",
              )}
            >
              <span className="break-words text-[11px] font-bold leading-tight">
                {optionsLabel(variant.combinations)}
              </span>
              <span className="flex flex-wrap items-center gap-2 text-[10px] font-semibold tabular-nums">
                <span
                  className={
                    stock > 0
                      ? "text-green-700 dark:text-green-400"
                      : "text-red-600 dark:text-red-400"
                  }
                >
                  {stock > 0
                    ? `Stock : ${stock}`
                    : en
                      ? "Out of stock (0)"
                      : "Rupture (0)"}
                </span>
                {price > 0 && (
                  <span className="text-muted-foreground">
                    {price.toLocaleString(en ? "en-GB" : "fr-FR")} FCFA
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

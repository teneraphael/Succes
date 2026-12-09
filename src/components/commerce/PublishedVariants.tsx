"use client";

import { useState } from "react";
import { Check, Circle } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { cn } from "@/lib/utils";
import {
  publishedVariantPrice,
  minimumOrderQuantity,
  purchasablePublishedVariant,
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
  const candidate = selectedPublishedVariant(
    variants,
    selection?.postId === post?.id ? selection?.variantId : null,
  );
  const selected = candidate && post && purchasablePublishedVariant(candidate, post) ? candidate : null;
  function select(variantId: string) {
    if (post && variants.some((v) => v.id === variantId && purchasablePublishedVariant(v, post))) {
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
  if (!selection.variants.length) {
    return post.variants?.length ? (
      <p className={cn("p-2 text-xs font-semibold text-amber-600", className)}>
        {en ? "Variants need to be corrected by the seller." : "Variantes à corriger par le vendeur."}
      </p>
    ) : null;
  }

  const label = en ? "Choose one variant" : "Sélectionnez une variante";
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
        {selection.variants.map((variant, index) => {
          const active = selection.selected?.id === variant.id;
          const stock = variant.stock;
          const price = publishedVariantPrice(variant, post);
          const available = purchasablePublishedVariant(variant, post);
          const minimum = minimumOrderQuantity(post.content);
          return (
            <button
              key={variant.id}
              type="button"
              aria-pressed={active}
              disabled={!available}
              onClick={() => selection.select(variant.id)}
              className={cn(
                "flex w-[156px] sm:w-[178px] shrink-0 flex-col gap-1.5 rounded-xl border-2 bg-background p-2.5 text-left text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4a90e2]",
                active
                  ? "border-[#4a90e2] bg-[#4a90e2]/10 ring-1 ring-inset ring-[#4a90e2]"
                  : "border-border",
                !available && "cursor-not-allowed opacity-70",
              )}
            >
              <span className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                <span>{en ? "Variant" : "Variante"} {index + 1}</span>
                {active ? <Check className="size-4 text-[#4a90e2]" /> : <Circle className="size-4 text-muted-foreground" />}
              </span>
              <span className="flex flex-col gap-0.5">
                {Object.entries(variant.combinations).map(([name, value]) => (
                  <span key={name} className="break-words text-xs leading-tight">
                    <span className="text-muted-foreground">{name} : </span>
                    <strong>{value}</strong>
                  </span>
                ))}
              </span>
              <span className="mt-auto border-t border-border pt-1.5">
                <span className="block text-sm font-extrabold tabular-nums">
                  {price > 0 ? `${price.toLocaleString(en ? "en-GB" : "fr-FR")} FCFA` : (en ? "Price unavailable" : "Prix indisponible")}
                </span>
                <span className={cn("block text-xs font-semibold tabular-nums", stock > 0 ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400")}>
                  {stock > 0 ? `Stock : ${stock}` : en ? "Out of stock (0)" : "Rupture (0)"}
                </span>
              </span>
              <span className={cn("rounded-md px-1.5 py-1 text-center text-[10px] font-bold", active ? "bg-[#4a90e2] text-white" : "bg-muted text-foreground")}>
                {!available ? (stock > 0 && stock < minimum ? (en ? `Minimum: ${minimum}` : `Minimum : ${minimum}`) : (en ? "Unavailable" : "Indisponible")) : active ? (en ? "Selected" : "Sélectionnée") : (en ? "Select" : "Sélectionner")}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";
import { ShoppingCart, Minus, Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useLanguage } from "@/components/LanguageProvider";
import { useSession } from "@/app/(main)/SessionProvider";
import {
  optionsLabel,
  productPrice,
  productTitle,
} from "@/lib/product-options";
import { useCart } from "./Cart";
import { useToast } from "@/components/ui/use-toast";

type ProductVariant = {
  id: string;
  combinations: unknown;
  price: number | null;
  stock: number;
};

type Product = {
  id: string;
  content: string;
  stock: number;
  price?: number;
  user: { id: string; displayName: string };
  variantsUnavailable?: boolean;
  variants?: ProductVariant[];
};

export default function OrderButton({
  post,
  selectedAttributes,
}: {
  post: Product;
  selectedAttributes?: Record<string, string>;
}) {
  const { lang } = useLanguage();
  const { user } = useSession();
  const en = lang === "en";
  const cart = useCart();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");

  const basePrice = Number(productPrice(post)) || 0;
  const variants = post.variants ?? [];
  const variant = variants.find((v) => v.id === variantId);

  const purchasable = (v: ProductVariant) =>
    Number(v.stock) > 0 && (Number(v.price) || basePrice) > 0;

  const stock = variants.length
    ? Number(variant?.stock ?? 0)
    : Number(post.stock ?? 0);

  const price = Number(variant?.price ?? basePrice) || 0;

  const available =
    !post.variantsUnavailable &&
    (variants.length
      ? variants.some(purchasable)
      : Number(post.stock ?? 0) > 0 && basePrice > 0);

  const isOwner = Boolean(user?.id && user.id === post.user.id);

  function show() {
    const hasSelectedAttrs =
      selectedAttributes && Object.keys(selectedAttributes).length > 0;

    const match = hasSelectedAttrs
      ? variants.find(
          (v) =>
            purchasable(v) &&
            v.combinations &&
            typeof v.combinations === "object" &&
            Object.entries(selectedAttributes!).every(
              ([k, val]) =>
                (v.combinations as Record<string, string>)[k] === val,
            ),
        )
      : undefined;

    setVariantId((match ?? variants.find(purchasable))?.id ?? null);
    setQuantity(1);
    setError("");
    setOpen(true);
  }

  function add(checkout: boolean) {
    if (!stock || quantity < 1 || quantity > stock || price <= 0) return;

    const added = cart.add({
      postId: post.id,
      variantId: variant?.id ?? null,
      quantity,
      price,
      stock,
      title: productTitle(post.content),
      seller: post.user.displayName,
      options:
        variant && variant.combinations && typeof variant.combinations === "object"
          ? optionsLabel(variant.combinations as Record<string, string>)
          : "",
    });

    if (!added) {
      setError(
        en
          ? "Stock limit reached in your cart."
          : "La quantité disponible est déjà dans votre panier.",
      );
      return;
    }

    setOpen(false);
    if (checkout) {
      cart.open();
    } else {
      toast({
        description: en ? "Added to cart." : "Article ajouté au panier.",
      });
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        disabled={!available || isOwner}
        title={
          post.variantsUnavailable
            ? en
              ? "Ordering temporarily unavailable"
              : "Commande temporairement indisponible"
            : undefined
        }
        className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#6ab344] px-2.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#5a9a38] disabled:opacity-50"
      >
        <ShoppingCart className="size-4" />
        <span>
          {post.variantsUnavailable
            ? en
              ? "Unavailable"
              : "Indisponible"
            : en
              ? "Order"
              : "Commander"}
        </span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl p-4 sm:p-6">
          <DialogTitle>{productTitle(post.content)}</DialogTitle>
          <DialogDescription>
            {en
              ? "Choose your options and quantity."
              : "Choisissez les options et la quantité."}
          </DialogDescription>

          {variants.length > 0 && (
            <label className="space-y-1 text-sm font-medium">
              <span>{en ? "Product option" : "Variante du produit"}</span>
              <select
                value={variantId ?? ""}
                onChange={(e) => {
                  setVariantId(e.target.value);
                  setQuantity(1);
                  setError("");
                }}
                className="w-full rounded-xl border bg-background p-3 text-sm"
              >
                {variants.map((v) => {
                  const vPrice = Number(v.price) || basePrice;
                  const vStock = Number(v.stock ?? 0);
                  const isSoldOut = vStock <= 0 || vPrice <= 0;

                  return (
                    <option key={v.id} value={v.id} disabled={isSoldOut}>
                      {optionsLabel(v.combinations as Record<string, string>)} —{" "}
                      {vPrice.toLocaleString("fr-FR")} FCFA{" "}
                      {vStock <= 0
                        ? en
                          ? "(Sold out)"
                          : "(Épuisé)"
                        : ""}
                    </option>
                  );
                })}
              </select>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">
                {en ? "Quantity" : "Quantité"}
              </p>
              <p className="text-xs text-muted-foreground">
                {stock} {en ? "available" : "disponibles"}
              </p>
            </div>

            <div className="flex items-center rounded-xl border">
              <button
                type="button"
                aria-label={en ? "Decrease quantity" : "Diminuer la quantité"}
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => q - 1)}
                className="p-3 disabled:opacity-40"
              >
                <Minus className="size-4" />
              </button>

              <input
                aria-label={en ? "Quantity" : "Quantité"}
                type="number"
                min="1"
                max={Math.max(1, stock)}
                value={quantity}
                onChange={(e) =>
                  setQuantity(
                    Math.min(
                      Math.max(1, Math.floor(Number(e.target.value) || 1)),
                      Math.max(1, stock),
                    ),
                  )
                }
                className="w-16 bg-background text-center text-sm font-bold"
              />

              <button
                type="button"
                aria-label={en ? "Increase quantity" : "Augmenter la quantité"}
                disabled={quantity >= stock}
                onClick={() => setQuantity((q) => q + 1)}
                className="p-3 disabled:opacity-40"
              >
                <Plus className="size-4" />
              </button>
            </div>
          </div>

          <div className="flex justify-between font-bold">
            <span>Total</span>
            <span className="text-[#6ab344]">
              {(price * quantity).toLocaleString("fr-FR")} FCFA
            </span>
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}

          <button
            disabled={!stock || !price}
            type="button"
            onClick={() => add(false)}
            className="rounded-xl border p-3 font-bold disabled:opacity-50"
          >
            {en ? "Add to cart" : "Ajouter au panier"}
          </button>

          <button
            disabled={!stock || !price}
            type="button"
            onClick={() => add(true)}
            className="rounded-xl bg-[#6ab344] p-3 font-bold text-white disabled:opacity-50"
          >
            {en ? "Order now" : "Commander maintenant"}
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}

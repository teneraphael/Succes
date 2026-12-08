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
import {
  orderLine,
  sellerWhatsApp,
  whatsappOrderUrl,
} from "@/lib/whatsapp-order";
import { useCart } from "./Cart";
import { useToast } from "@/components/ui/use-toast";

type Product = {
  id: string;
  content: string;
  stock: number;
  price?: number;
  user: {
    id: string;
    displayName: string;
    phoneNumber?: string | null;
    whatsappUrl?: string | null;
  };
  variantsUnavailable?: boolean;
  variants?: {
    id: string;
    combinations: unknown;
    price: number | null;
    stock: number;
  }[];
};
export default function OrderButton({
  post,
  selectedAttributes,
  className,
}: {
  post: Product;
  selectedAttributes?: Record<string, string>;
  className?: string;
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
  const combinations = (value: unknown): Record<string, string> =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        )
      : {};
  const variants = (post.variants ?? []).map((v) => ({
    ...v,
    combinations: combinations(v.combinations),
  }));
  const variant = variants.find((v) => v.id === variantId);
  const purchasable = (v: NonNullable<Product["variants"]>[number]) =>
    Number(v.stock) > 0 &&
    (Number(v.price) || basePrice) > 0 &&
    Object.keys(combinations(v.combinations)).length > 0;
  const phone = sellerWhatsApp(post);
  const attributeNames = [
    ...new Set(
      variants.flatMap((v) =>
        Object.keys(v.combinations as Record<string, string>),
      ),
    ),
  ];
  const chosen = (variant?.combinations ?? {}) as Record<string, string>;
  const stock = variants.length
    ? Number(variant?.stock ?? 0)
    : Number(post.stock ?? 0);
  const price = Number(variant?.price) || basePrice;
  const available =
    !post.variantsUnavailable &&
    (variants.length
      ? variants.some(purchasable)
      : Number(post.stock ?? 0) > 0 && price > 0);
  function show() {
    const match = variants.find(
      (v) =>
        purchasable(v) &&
        selectedAttributes &&
        Object.entries(selectedAttributes).length &&
        Object.entries(selectedAttributes).every(
          ([k, val]) => (v.combinations as Record<string, string>)[k] === val,
        ),
    );
    setVariantId((match ?? variants.find(purchasable))?.id ?? null);
    setQuantity(1);
    setError("");
    setOpen(true);
  }
  const isOwner = Boolean(user?.id && user.id === post.user.id);
  const line = orderLine(
    post,
    quantity,
    price,
    variant ? optionsLabel(chosen) : "",
  );
  const url =
    phone && stock >= quantity && !isOwner && !post.variantsUnavailable
      ? whatsappOrderUrl(phone, [line], en)
      : null;

  function selectAttribute(index: number, value: string) {
    const match = variants.find(
      (v) =>
        purchasable(v) &&
        attributeNames
          .slice(0, index)
          .every(
            (name) =>
              (v.combinations as Record<string, string>)[name] === chosen[name],
          ) &&
        (v.combinations as Record<string, string>)[attributeNames[index]] ===
          value,
    );
    if (match) {
      setVariantId(match.id);
      setQuantity(1);
      setError("");
    }
  }

  function track() {
    void fetch("/api/posts/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: post.id, type: "CHAT", itemType: "POST" }),
      keepalive: true,
    }).catch(() => {});
    setOpen(false);
  }

  function add() {
    if (!phone || !stock || quantity < 1 || quantity > stock || price <= 0)
      return;
    if (
      !cart.add({
        postId: post.id,
        variantId: variant?.id ?? null,
        quantity,
        price,
        stock,
        title: productTitle(post.content),
        seller: post.user.displayName,
        sellerId: post.user.id,
        phone,
        options: variant
          ? optionsLabel(variant.combinations as Record<string, string>)
          : "",
      })
    ) {
      setError(
        en
          ? "Stock limit reached in your cart."
          : "La quantité disponible est déjà dans votre panier.",
      );
      return;
    }
    setOpen(false);
    toast({ description: en ? "Added to cart." : "Article ajouté au panier." });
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
        className={`flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#6ab344] px-2.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#5a9a38] disabled:opacity-50 ${className ?? ""}`}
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
        <DialogContent
          overlayClassName="z-[120]"
          className="z-[130] max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl p-4 sm:p-6"
        >
          <DialogTitle>{productTitle(post.content)}</DialogTitle>
          <DialogDescription>
            {en
              ? "Choose your options and quantity."
              : "Choisissez les options et la quantité."}
          </DialogDescription>
          {attributeNames.map((name, index) => {
            const values = [
              ...new Set(
                variants
                  .filter(
                    (v) =>
                      purchasable(v) &&
                      attributeNames
                        .slice(0, index)
                        .every(
                          (n) =>
                            (v.combinations as Record<string, string>)[n] ===
                            chosen[n],
                        ),
                  )
                  .map((v) => (v.combinations as Record<string, string>)[name])
                  .filter(Boolean),
              ),
            ];
            return (
              <label key={name} className="space-y-1 text-sm font-medium">
                <span>{name}</span>
                <select
                  value={chosen[name] ?? ""}
                  onChange={(e) => selectAttribute(index, e.target.value)}
                  className="w-full rounded-xl border bg-background p-3 text-sm"
                >
                  {values.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
          {variant && (
            <p className="text-sm text-muted-foreground">
              {optionsLabel(chosen)} · {price.toLocaleString("fr-FR")} FCFA /{" "}
              {en ? "unit" : "unité"}
            </p>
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
          {!phone && (
            <p role="alert" className="text-sm text-red-600">
              {en
                ? "Seller WhatsApp number unavailable."
                : "Numéro WhatsApp du vendeur indisponible."}
            </p>
          )}
          <button
            disabled={!url}
            type="button"
            onClick={add}
            className="rounded-xl border p-3 font-bold disabled:opacity-50"
          >
            {en ? "Add to cart" : "Ajouter au panier"}
          </button>
          <p className="text-xs text-muted-foreground">
            {en
              ? "WhatsApp opens with your order ready to send. Payment and delivery are arranged with the seller."
              : "Votre commande sera préparée dans WhatsApp. Le paiement et la livraison se règlent directement avec le vendeur."}
          </p>
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={track}
              className="rounded-xl bg-[#6ab344] p-3 text-center font-bold text-white"
            >
              {en ? "Order now" : "Commander maintenant"}
            </a>
          ) : (
            <button
              disabled
              type="button"
              className="rounded-xl bg-[#6ab344] p-3 font-bold text-white opacity-50"
            >
              {en ? "Order now" : "Commander maintenant"}
            </button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

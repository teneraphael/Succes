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
  publishedVariants,
  publishedVariantPrice,
  purchasablePublishedVariant,
  productTitle,
  minimumOrderQuantity,
  MAX_ORDER_QUANTITY,
} from "@/lib/product-options";
import {
  orderLine,
  createOrderReference,
  whatsappOrderUrl,
} from "@/lib/whatsapp-order";
import PublishedVariants from "./PublishedVariants";
import { useStockCheckout } from "./use-stock-checkout";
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
  selectedVariantId,
  className,
}: {
  post: Product;
  selectedVariantId?: string;
  className?: string;
}) {
  const { lang } = useLanguage();
  const { user } = useSession();
  const en = lang === "en";
  const signedIn = Boolean(user?.id);
  const signInHint = en ? "Sign in to order." : "Connectez-vous pour commander.";
  const cart = useCart();
  const checkout = useStockCheckout();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const minimum = minimumOrderQuantity(post.content);
  const basePrice = Number(productPrice(post)) || 0;
  const variants = publishedVariants(post.variants);
  const hasVariants = Boolean(post.variants?.length);
  const purchasable = (v: (typeof variants)[number]) => purchasablePublishedVariant(v, post);
  const variant = variants.find((v) => v.id === variantId && purchasable(v));
  const stock = hasVariants ? (variant?.stock ?? 0) : Number(post.stock ?? 0);
  const price = hasVariants ? (variant ? publishedVariantPrice(variant, post) : 0) : basePrice;
  const available = !post.variantsUnavailable &&
    (hasVariants ? variants.some(purchasable) : Number(post.stock ?? 0) >= minimum && price > 0);

  function show() {
    if (!signedIn) return;
    const match = variants.find(v => v.id === selectedVariantId && purchasable(v));
    setVariantId(match?.id ?? null);
    setQuantity(minimum);
    setError("");
    checkout.clearError();
    setReference(createOrderReference());
    setOpen(true);
  }
  const isOwner = Boolean(user?.id && user.id === post.user.id);
  const line = orderLine(
    post,
    quantity,
    price,
    variant ? optionsLabel(variant.combinations) : "",
    variant ? { variantId: variant.id, stock: variant.stock } : undefined,
  );
  const url =
    signedIn && quantity >= minimum && quantity <= MAX_ORDER_QUANTITY && stock >= quantity && !isOwner && !post.variantsUnavailable
      ? whatsappOrderUrl([line], reference, en)
      : null;

  function selectVariant(id: string) {
    if (variants.some(v => v.id === id && purchasable(v))) {
      setVariantId(id);
      setQuantity(minimum);
      setError("");
    }
  }

  function confirmOrder() {
    if (!url || checkout.busy || !signedIn) {
      if (!signedIn) setError(signInHint);
      return;
    }
    void checkout.checkout(reference,[{postId:post.id,variantId:variant?.id??null,quantity,price}],en,()=>{
      void fetch("/api/posts/track",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:post.id,type:"CHAT",itemType:"POST"}),keepalive:true}).catch(()=>{});
      setOpen(false);
    });
  }

  function add() {
    if (
      !signedIn ||
      isOwner ||
      post.variantsUnavailable ||
      !stock ||
      quantity < minimum || quantity > MAX_ORDER_QUANTITY ||
      quantity > stock ||
      price <= 0
    )
      return;
    if (
      !cart.add({
        postId: post.id,
        variantId: variant?.id ?? null,
        quantity,
        minimumQuantity: minimum,
        price,
        stock,
        title: productTitle(post.content),
        seller: post.user.displayName,
        sellerId: post.user.id,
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
        disabled={!signedIn || !available || isOwner}
        title={
          !signedIn ? signInHint : post.variantsUnavailable
            ? en
              ? "Ordering temporarily unavailable"
              : "Commande temporairement indisponible"
            : undefined
        }
        className={`flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-bold text-white shadow-sm transition disabled:cursor-not-allowed ${signedIn ? "bg-[#6ab344] hover:bg-[#5a9a38] disabled:opacity-50" : "bg-gray-400 disabled:opacity-100"} ${className ?? ""}`}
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
          {minimum > 1 && <span className="block text-[10px] font-medium">Min. {minimum} {en ? "pcs" : "pièces"}</span>}
        </span>
      </button>
      <Dialog open={open && signedIn} onOpenChange={value=>{if (!checkout.busy) setOpen(value)}}>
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
          {minimum > 1 && <p className="rounded-lg bg-muted p-2 text-xs font-semibold">{en ? `Minimum order: ${minimum} pieces per selected variant.` : `Commande minimale : ${minimum} pièces par variante sélectionnée.`}</p>}
          {hasVariants && (
            <PublishedVariants post={post} selection={{ variants, selected: variant ?? null, select: id=>{if (!checkout.busy) selectVariant(id)} }} />
          )}
          {hasVariants && !variant && (
            <p className="text-sm font-medium text-muted-foreground">
              {en ? "Select an exact variant to continue." : "Sélectionnez une variante précise pour continuer."}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">
                {en ? "Quantity" : "Quantité"}
              </p>
              <p className="text-xs text-muted-foreground">
                {hasVariants && !variant ? (en ? "Select a variant" : "Choisissez une variante") : `${stock} ${en ? "available" : "disponibles"}`}
              </p>
            </div>
            <div className="flex items-center rounded-xl border">
              <button
                type="button"
                aria-label={en ? "Decrease quantity" : "Diminuer la quantité"}
                disabled={checkout.busy || stock < minimum || quantity <= minimum}
                onClick={() => setQuantity((q) => q - 1)}
                className="p-3 disabled:opacity-40"
              >
                <Minus className="size-4" />
              </button>
              <input
                aria-label={en ? "Quantity" : "Quantité"}
                type="number"
                min={minimum}
                max={Math.max(minimum, Math.min(stock, MAX_ORDER_QUANTITY))}
                disabled={checkout.busy || stock < minimum}
                value={quantity}
                onChange={(e) =>
                  setQuantity(
                    Math.min(
                      Math.max(minimum, Math.floor(Number(e.target.value) || minimum)),
                      Math.max(minimum, Math.min(stock, MAX_ORDER_QUANTITY)),
                    ),
                  )
                }
                className="w-16 bg-background text-center text-sm font-bold"
              />
              <button
                type="button"
                aria-label={en ? "Increase quantity" : "Augmenter la quantité"}
                disabled={checkout.busy || stock < minimum || quantity >= Math.min(stock, MAX_ORDER_QUANTITY)}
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
              {hasVariants && !variant ? "—" : `${(price * quantity).toLocaleString("fr-FR")} FCFA`}
            </span>
          </div>
          {(error || checkout.error) && (
            <p role="alert" className="text-sm text-red-600">
              {error || checkout.error}
            </p>
          )}
          <button
            disabled={!url || checkout.busy}
            type="button"
            onClick={add}
            className="rounded-xl border p-3 font-bold disabled:opacity-50"
          >
            {en ? "Add to cart" : "Ajouter au panier"}
          </button>
          <p className="text-xs text-muted-foreground">
            {en
              ? "WhatsApp opens with your order ready to send. DealCity will help arrange payment and delivery."
              : "Votre commande sera préparée dans WhatsApp. DealCity vous accompagne pour le paiement et la livraison."}
          </p>
          <button type="button" disabled={!url || checkout.busy} onClick={confirmOrder}
            className={`rounded-xl p-3 text-center font-bold text-white disabled:cursor-not-allowed ${signedIn ? "bg-[#6ab344] disabled:opacity-50" : "bg-gray-400"}`}>
            {checkout.busy ? (en ? "Recording order…" : "Enregistrement…") : en ? "Order now" : "Commander maintenant"}
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}

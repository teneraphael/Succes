"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ShoppingCart, Trash2, Minus, Plus } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { useSession } from "@/app/(main)/SessionProvider";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { createOrderReference, whatsappOrderUrl } from "@/lib/whatsapp-order";
import { validMinimumOrderQuantity, MAX_ORDER_QUANTITY } from "@/lib/product-options";
import { useStockCheckout } from "./use-stock-checkout";

export type CartItem = {
  postId: string;
  variantId: string | null;
  title: string;
  options: string;
  price: number;
  stock: number;
  quantity: number;
  minimumQuantity?: number;
  seller: string;
  sellerId?: string;
};
const key = (item: CartItem) => JSON.stringify([item.postId, item.variantId]);
const minimumFor = (item: CartItem) => validMinimumOrderQuantity(item.minimumQuantity ?? 1) ? (item.minimumQuantity ?? 1) : 1;
const money = (amount: number) => amount.toLocaleString("fr-FR") + " FCFA";

type CartContext = {
  items: CartItem[];
  add: (item: CartItem) => boolean;
  open: () => void;
};
const Context = createContext<CartContext | null>(null);
export function useCart() {
  const cart = useContext(Context);
  if (!cart) throw new Error("CartProvider missing");
  return cart;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const checkout = useStockCheckout();
  const { user } = useSession();
  const signedIn = Boolean(user?.id);
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState("");
  const { lang } = useLanguage();
  const en = lang === "en";

  useEffect(() => {
    try {
      const stored = JSON.parse(
        sessionStorage.getItem("dealcity:cart:v1") ?? "[]",
      );
      if (Array.isArray(stored))
        setItems(
          stored
            .filter(
              (i) =>
                i &&
                typeof i.postId === "string" &&
                Number.isInteger(i.quantity) &&
                i.quantity > 0 &&
                Number.isInteger(i.price) &&
                i.price > 0,
            )
            .slice(0, 100),
        );
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        sessionStorage.setItem("dealcity:cart:v1", JSON.stringify(items));
      } catch {}
  }, [items, ready]);

  function add(item: CartItem) {
    if (!signedIn || !Number.isSafeInteger(item.quantity) || item.quantity < minimumFor(item)) return false;
    const existing = items.find((i) => key(i) === key(item));
    if (
      (existing?.quantity ?? 0) + item.quantity > Math.min(item.stock, MAX_ORDER_QUANTITY) ||
      (!existing && items.length >= 100)
    )
      return false;
    setItems((previous) =>
      existing
        ? previous.map((i) =>
            key(i) === key(item)
              ? { ...item, quantity: i.quantity + item.quantity }
              : i,
          )
        : [...previous, item],
    );
    return true;
  }
  function openCart() {
    checkout.clearError();
    setReference(createOrderReference());
    setOpen(true);
  }
  function quantity(item: CartItem, amount: number) {
    setItems((previous) =>
      previous.map((i) =>
        key(i) === key(item)
          ? { ...i, quantity: Math.max(minimumFor(i), Math.min(i.stock, MAX_ORDER_QUANTITY, amount)) }
          : i,
      ),
    );
  }
  const url = whatsappOrderUrl(items, reference, en);
  const validQuantities = items.every(i => Number.isSafeInteger(i.quantity) && i.quantity >= minimumFor(i) && i.quantity <= Math.min(i.stock, MAX_ORDER_QUANTITY));
  function confirmCart() {
    if (!signedIn || !url || checkout.busy || !validQuantities) return;
    void checkout.checkout(reference,items.map(({postId,variantId,quantity,price})=>({postId,variantId,quantity,price})),en,()=>{
      setItems([]);
      setOpen(false);
    });
  }

  return (
    <Context.Provider value={{ items, add, open: openCart }}>
      {children}
      <Dialog open={open} onOpenChange={value=>{if (!checkout.busy) setOpen(value)}}>
        <DialogContent
          overlayClassName="z-[120]"
          className="z-[130] max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl p-4 sm:p-6"
        >
          <DialogTitle>{en ? "Your cart" : "Votre panier"}</DialogTitle>
          <DialogDescription>
            {en
              ? "Order without leaving this page."
              : "Commandez sans quitter cette page."}
          </DialogDescription>
          {!items.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {en ? "Your cart is empty." : "Votre panier est vide."}
            </p>
          ) : (
            <div className="space-y-4">
              <div className="divide-y rounded-xl border px-3">
                {items.map((item) => (
                  <div key={key(item)} className="space-y-2 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words font-bold">{item.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.seller}
                          {item.options ? " · " + item.options : ""}
                        </p>
                        {minimumFor(item) > 1 && <p className="text-xs text-muted-foreground">Min. {minimumFor(item)} {en ? "pcs" : "pièces"}</p>}
                        <p className="text-xs font-semibold">
                          {money(item.price)} / {en ? "unit" : "unité"}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={checkout.busy}
                        aria-label={en ? "Remove item" : "Retirer l’article"}
                        onClick={() =>
                          setItems((prev) =>
                            prev.filter((i) => key(i) !== key(item)),
                          )
                        }
                        className="p-2 text-muted-foreground hover:text-red-500"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3 rounded-lg border">
                        <button
                          type="button"
                          disabled={checkout.busy || item.quantity <= minimumFor(item)}
                          aria-label="−"
                          onClick={() => quantity(item, item.quantity - 1)}
                          className="p-2 disabled:opacity-40"
                        >
                          <Minus className="size-4" />
                        </button>
                        <span className="text-sm tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={checkout.busy || item.quantity >= Math.min(item.stock, MAX_ORDER_QUANTITY)}
                          aria-label="+"
                          onClick={() => quantity(item, item.quantity + 1)}
                          className="p-2 disabled:opacity-40"
                        >
                          <Plus className="size-4" />
                        </button>
                      </div>
                      <span className="font-bold">
                        {money(item.price * item.quantity)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-between gap-2 font-bold">
                <span>{en ? "Products total" : "Total des produits"}</span>
                <span className="text-[#6ab344]">
                  {money(
                    items.reduce((sum, i) => sum + i.price * i.quantity, 0),
                  )}
                </span>
              </div>
              <p className="rounded-lg bg-muted p-3 text-xs">
                {en
                  ? "Send your entire cart to DealCity in one WhatsApp message. DealCity will help arrange payment and delivery."
                  : "Envoyez tout votre panier à DealCity dans un seul message WhatsApp. DealCity vous accompagne pour le paiement et la livraison."}
              </p>
              {checkout.error && <p role="alert" className="text-sm text-red-600">{checkout.error}</p>}
              {!validQuantities && <p role="alert" className="text-xs text-red-600">{en ? "Check minimum quantities and available stock." : "Vérifiez les quantités minimales et le stock disponible."}</p>}
              {url && (
                <button type="button" onClick={confirmCart} disabled={!signedIn || checkout.busy || !validQuantities}
                  title={!signedIn ? (en ? "Sign in to order." : "Connectez-vous pour commander.") : undefined}
                  className={`block w-full rounded-xl p-3 text-center font-bold text-white disabled:cursor-not-allowed ${signedIn ? "bg-[#6ab344] disabled:opacity-50" : "bg-gray-400"}`}>
                  {checkout.busy ? (en ? "Recording order…" : "Enregistrement…") : en ? "Order with DealCity" : "Commander auprès de DealCity"}
                </button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Context.Provider>
  );
}

export function CartButton() {
  const cart = useCart();
  const { lang } = useLanguage();
  const count = cart.items.reduce((sum, i) => sum + i.quantity, 0);
  return (
    <button
      type="button"
      onClick={cart.open}
      aria-label={lang === "en" ? "Open cart" : "Ouvrir le panier"}
      className="relative flex shrink-0 items-center justify-center rounded-full p-2 text-foreground hover:bg-muted"
    >
      <ShoppingCart className="size-5" />
      {count > 0 && (
        <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#6ab344] px-1 text-center text-[10px] font-bold text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}

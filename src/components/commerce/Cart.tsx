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
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { whatsappOrderUrl } from "@/lib/whatsapp-order";

export type CartItem = {
  postId: string;
  variantId: string | null;
  title: string;
  options: string;
  price: number;
  stock: number;
  quantity: number;
  seller: string;
  sellerId?: string;
  phone?: string;
};
const key = (item: CartItem) => JSON.stringify([item.postId, item.variantId]);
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
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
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
    const existing = items.find((i) => key(i) === key(item));
    if (
      (existing?.quantity ?? 0) + item.quantity > item.stock ||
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
    setOpen(true);
  }
  function quantity(item: CartItem, amount: number) {
    setItems((previous) =>
      previous.map((i) =>
        key(i) === key(item)
          ? { ...i, quantity: Math.max(1, Math.min(i.stock, amount)) }
          : i,
      ),
    );
  }
  const groups = new Map<string, CartItem[]>();
  for (const item of items) {
    const group = JSON.stringify([
      item.sellerId ?? item.seller,
      item.phone ?? "",
    ]);
    groups.set(group, [...(groups.get(group) ?? []), item]);
  }

  return (
    <Context.Provider value={{ items, add, open: openCart }}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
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
                        <p className="text-xs font-semibold">
                          {money(item.price)} / {en ? "unit" : "unité"}
                        </p>
                      </div>
                      <button
                        type="button"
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
                          disabled={item.quantity <= 1}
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
                          disabled={item.quantity >= item.stock}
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
                  ? "Send one order per seller on WhatsApp. Payment and delivery are agreed directly with each seller."
                  : "Envoyez une commande par vendeur sur WhatsApp. Le paiement et la livraison se règlent directement avec chaque vendeur."}
              </p>
              {[...groups.entries()].map(([id, group]) => {
                const url = group[0].phone
                  ? whatsappOrderUrl(group[0].phone, group, en)
                  : null;
                return (
                  <div key={id} className="space-y-2 rounded-xl border p-3">
                    <div className="flex justify-between gap-2 text-sm font-semibold">
                      <span>{group[0].seller}</span>
                      <span>
                        {money(
                          group.reduce(
                            (sum, i) => sum + i.price * i.quantity,
                            0,
                          ),
                        )}
                      </span>
                    </div>
                    {url ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-xl bg-[#6ab344] p-3 text-center font-bold text-white"
                      >
                        {en ? "Send order" : "Commander"}
                      </a>
                    ) : (
                      <p className="text-xs text-red-600">
                        {en
                          ? "Please remove and re-add these items to get the seller’s WhatsApp number."
                          : "Retirez puis ajoutez à nouveau ces articles pour récupérer le numéro WhatsApp du vendeur."}
                      </p>
                    )}
                  </div>
                );
              })}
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

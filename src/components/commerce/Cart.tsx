"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ShoppingCart, Trash2, Minus, Plus, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/app/(main)/SessionProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { submitOrder } from "@/actions/order";

export type CartItem = {
  postId: string; variantId: string | null; title: string; options: string;
  price: number; stock: number; quantity: number; seller: string;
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
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const { user } = useSession();
  const { lang } = useLanguage();
  const en = lang === "en";
  const query = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem("dealcity:cart:v1") ?? "[]");
      if (Array.isArray(stored)) setItems(stored.filter(i => i && typeof i.postId === "string" && Number.isInteger(i.quantity) && i.quantity > 0 && Number.isInteger(i.price) && i.price > 0).slice(0, 100));
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) try { sessionStorage.setItem("dealcity:cart:v1", JSON.stringify(items)); } catch {}
  }, [items, ready]);

  function add(item: CartItem) {
    const existing = items.find(i => key(i) === key(item));
    if (pending || (existing?.quantity ?? 0) + item.quantity > item.stock || (!existing && items.length >= 100)) return false;
    setItems(previous => existing
      ? previous.map(i => key(i) === key(item) ? { ...item, quantity: i.quantity + item.quantity } : i)
      : [...previous, item]);
    setSuccess("");
    return true;
  }
  function openCart() { setError(""); setSuccess(""); setOpen(true); }
  function quantity(item: CartItem, amount: number) {
    setItems(previous => previous.map(i => key(i) === key(item) ? { ...i, quantity: Math.max(1, Math.min(i.stock, amount)) } : i));
  }
  async function checkout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !items.length || !user) return;
    setPending(true); setError("");
    try {
      const result = await submitOrder(new FormData(event.currentTarget), items.map(({ postId, variantId, quantity, price }) => ({ postId, variantId, quantity, price })));
      if (!result.success) setError(result.error ?? "Commande impossible.");
      else {
        setItems([]);
        setSuccess(en ? "Order placed! The seller will contact you about delivery." : "Commande enregistrée ! Le vendeur vous contactera pour la livraison.");
        await query.invalidateQueries({ queryKey: ["post-feed"] });
        router.refresh();
      }
    } catch { setError(en ? "Unable to place the order. Try again." : "Impossible d’enregistrer la commande. Réessayez."); }
    finally { setPending(false); }
  }

  return <Context.Provider value={{ items, add, open: openCart }}>
    {children}
    <Dialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl p-4 sm:p-6">
        <DialogTitle>{en ? "Your cart" : "Votre panier"}</DialogTitle>
        <DialogDescription>{en ? "Order without leaving this page." : "Commandez sans quitter cette page."}</DialogDescription>
        {success ? <div role="status" className="rounded-xl bg-[#6ab344]/10 p-4 text-sm"><CheckCircle2 className="mb-2 text-[#6ab344]" />{success}</div> :
         !items.length ? <p className="py-8 text-center text-sm text-muted-foreground">{en ? "Your cart is empty." : "Votre panier est vide."}</p> :
        <form onSubmit={checkout} className="space-y-4">
          <div className="divide-y rounded-xl border px-3">
            {items.map(item => <div key={key(item)} className="space-y-2 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="font-bold break-words">{item.title}</p><p className="text-xs text-muted-foreground">{item.seller}{item.options ? " · " + item.options : ""}</p><p className="text-xs font-semibold">{money(item.price)} / {en ? "unit" : "unité"}</p></div>
                <button type="button" disabled={pending} aria-label={en ? "Remove item" : "Retirer l’article"} onClick={() => setItems(prev => prev.filter(i => key(i) !== key(item)))} className="p-2 text-muted-foreground hover:text-red-500"><Trash2 className="size-4" /></button>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 rounded-lg border">
                  <button type="button" disabled={pending || item.quantity <= 1} aria-label="−" onClick={() => quantity(item, item.quantity - 1)} className="p-2 disabled:opacity-40"><Minus className="size-4" /></button>
                  <span className="text-sm tabular-nums">{item.quantity}</span>
                  <button type="button" disabled={pending || item.quantity >= item.stock} aria-label="+" onClick={() => quantity(item, item.quantity + 1)} className="p-2 disabled:opacity-40"><Plus className="size-4" /></button>
                </div>
                <span className="font-bold">{money(item.price * item.quantity)}</span>
              </div>
            </div>)}
          </div>
          <div className="flex justify-between gap-2 font-bold"><span>{en ? "Products total" : "Total des produits"}</span><span className="text-[#6ab344]">{money(items.reduce((sum, i) => sum + i.price * i.quantity, 0))}</span></div>
          {user ? <>
            <fieldset disabled={pending} className="space-y-2">
              <legend className="mb-2 font-semibold">{en ? "Delivery details" : "Informations de livraison"}</legend>
              <label className="block text-xs font-medium">{en ? "Full name" : "Nom complet"}<input name="name" required minLength={2} maxLength={120} defaultValue={user.displayName} autoComplete="name" className="mt-1 w-full rounded-xl border bg-background p-3 text-sm" /></label>
              <label className="block text-xs font-medium">{en ? "Phone" : "Téléphone"}<input name="phone" type="tel" required minLength={6} maxLength={30} autoComplete="tel" className="mt-1 w-full rounded-xl border bg-background p-3 text-sm" /></label>
              <label className="block text-xs font-medium">{en ? "Delivery address" : "Adresse de livraison (ville, quartier, repère)"}<textarea name="address" required minLength={5} maxLength={500} rows={2} autoComplete="street-address" className="mt-1 w-full rounded-xl border bg-background p-3 text-sm" /></label>
            </fieldset>
            <p className="rounded-lg bg-muted p-3 text-xs">{en ? "Cash on delivery. Delivery arrangements with the seller." : "Paiement à la livraison. Modalités et frais de livraison à convenir avec le vendeur."}</p>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <button disabled={pending} type="submit" className="w-full rounded-xl bg-[#6ab344] p-3 font-bold text-white disabled:opacity-50">{pending ? (en ? "Sending…" : "Envoi…") : (en ? "Confirm order" : "Confirmer la commande")}</button>
          </> : <Link href="/login" className="block rounded-xl bg-[#4a90e2] p-3 text-center font-bold text-white">{en ? "Sign in to order" : "Connectez-vous pour commander"}</Link>}
        </form>}
      </DialogContent>
    </Dialog>
  </Context.Provider>;
}

export function CartButton() {
  const cart = useCart();
  const { lang } = useLanguage();
  const count = cart.items.reduce((sum, i) => sum + i.quantity, 0);
  return <button type="button" onClick={cart.open} aria-label={lang === "en" ? "Open cart" : "Ouvrir le panier"} className="relative flex shrink-0 items-center justify-center rounded-full p-2 text-foreground hover:bg-muted">
    <ShoppingCart className="size-5" />{count > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#6ab344] px-1 text-center text-[10px] font-bold text-white">{count > 99 ? "99+" : count}</span>}
  </button>;
}

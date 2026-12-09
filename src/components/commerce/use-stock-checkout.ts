"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { submitWhatsAppOrder } from "@/actions/order";
import { whatsappOrderUrl } from "@/lib/whatsapp-order";

export type CheckoutLine = {postId:string;variantId:string|null;quantity:number;price:number};
type Stock = {postId:string;stock:number;variants:{id:string;stock:number}[]};

export function updateStockCache(data: unknown, stocks: Stock[]): unknown {
  if (!data || typeof data !== "object") return data;
  const value = data as Record<string,unknown>;
  if (Array.isArray(value.pages)) return {...value,pages:value.pages.map(p=>updateStockCache(p,stocks))};
  if (Array.isArray(value.posts)) return {...value,posts:value.posts.map(p=>updateStockCache(p,stocks))};
  const stock = stocks.find(s=>s.postId===value.id);
  if (!stock) return data;
  return {...value,stock:stock.stock,...(Array.isArray(value.variants)?{
    variants:value.variants.map(v=>({...v,stock:stock.variants.find(s=>s.id===v.id)?.stock??v.stock})),
  }:{})};
}

export function useStockCheckout() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const inFlight = useRef(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function checkout(reference:string,items:CheckoutLine[],en:boolean,onSuccess:()=>void) {
    if (inFlight.current) return;
    inFlight.current=true;
    setBusy(true);
    setError("");
    const filter = {predicate:(q:{queryKey:readonly unknown[]})=>q.queryKey[0]==="post-feed"||q.queryKey[0]==="post-details"};
    try {
      const result = await submitWhatsAppOrder(reference,items);
      if (!result.success) {
        setError(result.error);
        void queryClient.invalidateQueries(filter);
        return;
      }
      const url = whatsappOrderUrl(result.lines,reference,en);
      if (!url) throw new Error("Commande enregistrée, lien WhatsApp indisponible. Réessayez.");
      await queryClient.cancelQueries(filter);
      queryClient.setQueriesData(filter,data=>updateStockCache(data,result.stocks));
      void queryClient.invalidateQueries(filter);
      router.refresh();
      onSuccess();
      // Same-tab navigation works in mobile WebViews without an async popup.
      window.location.assign(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Impossible d'enregistrer la commande. Réessayez.");
      void queryClient.invalidateQueries(filter);
    } finally {
      inFlight.current=false;
      setBusy(false);
    }
  }
  return {checkout,busy,error,clearError:()=>setError("")};
}

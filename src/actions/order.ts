"use server";

import prisma from "@/lib/prisma";
import { validateRequest } from "@/auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { optionsLabel, productPrice, minimumOrderQuantity } from "@/lib/product-options";

const itemSchema = z.object({
  postId: z.string().min(1),
  variantId: z.string().min(1).nullable(),
  quantity: z.number().int().min(1).max(100000),
  price: z.number().int().positive(),
});

export async function submitOrder(formData: FormData, cartItems: unknown) {
  const { user } = await validateRequest();
  if (!user) return { success: false, error: "Veuillez vous connecter pour passer commande." };
  const parsed = z.array(itemSchema).min(1).max(100).safeParse(cartItems);
  const contact = z.object({
    customerName: z.string().trim().min(2).max(120),
    customerPhone: z.string().trim().min(6).max(30).regex(/^[+\d\s().-]+$/),
    customerAddress: z.string().trim().min(5).max(500),
  }).safeParse({ customerName: formData.get("name"), customerPhone: formData.get("phone"), customerAddress: formData.get("address") });
  if (!parsed.success || !contact.success) return { success: false, error: "Vérifiez les articles et vos coordonnées." };
  const items = parsed.data;
  if (new Set(items.map(i => JSON.stringify([i.postId, i.variantId]))).size !== items.length) return { success: false, error: "Articles en double." };

  try {
    const orderIds = await prisma.$transaction(async tx => {
      const ids: string[] = [];
      const postIds = [...new Set(items.map(i => i.postId))].sort();
      for (const postId of postIds) {
        const post = await tx.post.findUnique({ where: { id: postId }, include: { variants: true } });
        if (!post || post.userId === user.id) throw new Error("Cet article ne peut pas être commandé.");
        const lines = items.filter(i => i.postId === postId);
        const quantity = lines.reduce((sum, i) => sum + i.quantity, 0);
        const orderItems = [];
        let totalAmount = 0;
        for (const line of lines) {
          const minimum = minimumOrderQuantity(post.content);
          if (line.quantity < minimum) throw new Error(`Quantité minimale : ${minimum} pièces par variante.`);
          const variant = post.variants.find(v => v.id === line.variantId);
          if (post.variants.length ? !variant : line.variantId !== null) throw new Error("Une variante n'est plus disponible.");
          const price = variant?.price ?? productPrice(post);
          if (!Number.isInteger(price) || price <= 0 || price !== line.price) throw new Error("Le prix a changé. Retirez l'article du panier et ajoutez-le à nouveau.");
          if (variant) {
            const result = await tx.productVariant.updateMany({ where: { id: variant.id, postId, stock: { gte: line.quantity } }, data: { stock: { decrement: line.quantity } } });
            if (!result.count) throw new Error("Stock insuffisant pour une variante.");
          }
          const combinations = variant?.combinations as Record<string, string> | undefined;
          orderItems.push({
            productId: postId, variantId: variant?.id ?? null, quantity: line.quantity, price,
            optionsLabel: combinations ? optionsLabel(combinations) : null,
            color: combinations ? Object.entries(combinations).find(([key]) => /^(couleur|color)$/i.test(key))?.[1] ?? null : null,
          });
          totalAmount += price * line.quantity;
        }
        if (!Number.isSafeInteger(totalAmount) || totalAmount > 2147483647) throw new Error("Montant trop élevé.");
        const updated = await tx.post.updateMany({ where: { id: postId, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } });
        if (!updated.count) throw new Error("Stock insuffisant pour cet article.");
        const commission = Math.round(totalAmount * 0.1);
        const order = await tx.order.create({ data: {
          ...contact.data, quantity, total: totalAmount, totalAmount, commission,
          sellerEarnings: totalAmount - commission, status: "PENDING", paymentMethod: "CASH_ON_DELIVERY",
          userId: user.id, sellerId: post.userId, postId,
          items: { create: orderItems },
        } });
        ids.push(order.id);
      }
      return ids;
    }, { timeout: 15000 });
    revalidatePath("/");
    revalidatePath("/seller/dashboard");
    return { success: true, orderIds, message: "Commande enregistrée ! Le vendeur vous contactera pour la livraison." };
  } catch (error) {
    console.error("Erreur commande:", error);
    const message = error instanceof Error && /^(Stock|Cet article|Une variante|Le prix|Quantité minimale|Montant)/.test(error.message)
      ? error.message : "Impossible d'enregistrer la commande. Réessayez.";
    return { success: false, error: message };
  }
}

// WhatsApp checkout is a pending reservation, not a paid order.
// Unique, deterministic IDs let a retry reopen the same order without reducing stock twice.
export async function submitWhatsAppOrder(reference: string, cartItems: unknown) {
  const { user } = await validateRequest();
  if (!user) return { success: false as const, error: "Veuillez vous connecter pour passer commande." };
  const buyerId = user.id;
  const parsed = z.array(itemSchema).min(1).max(100).safeParse(cartItems);
  if (!/^[A-Z0-9-]{8,80}$/.test(reference) || !parsed.success)
    return { success: false as const, error: "Commande invalide." };
  const items = parsed.data;
  if (new Set(items.map(i => JSON.stringify([i.postId, i.variantId]))).size !== items.length)
    return { success: false as const, error: "Articles en double." };
  const { createHash } = await import("node:crypto");
  const { publishedVariants, publishedVariantPrice, productTitle } = await import("@/lib/product-options");
  const { whatsappOrderUrl } = await import("@/lib/whatsapp-order");
  const postIds = [...new Set(items.map(i => i.postId))].sort();
  const orderId = (postId: string) => "wa_" + createHash("sha256").update(JSON.stringify([buyerId, reference, postId])).digest("hex");
  type Line = import("@/lib/whatsapp-order").WhatsAppOrderLine;
  type Snapshot = {postId: string; stock: number; variants: {id:string;stock:number}[]};
  async function existingOrder() {
    const orders = await prisma.order.findMany({
      where: {id:{in:postIds.map(orderId)},userId:buyerId},
      include:{items:true,post:{include:{user:{select:{id:true,displayName:true}},variants:true}}},
    });
    if (!orders.length) return null;
    if (orders.length !== postIds.length || orders.some(o=>o.status === "CANCELLED")) throw new Error("Cette commande ne peut pas être réutilisée.");
    const saved = orders.flatMap(o=>o.items.map(i=>({postId:i.productId,variantId:i.variantId,quantity:i.quantity,price:i.price})));
    const key = (i: typeof items[number]) => JSON.stringify([i.postId,i.variantId,i.quantity,i.price]);
    if (saved.length !== items.length || saved.some(i=>!items.some(j=>key(j)===key(i)))) throw new Error("Cette référence correspond à une autre commande.");
    return {
      lines:orders.flatMap(o=>o.items.map(i=>({
        postId:i.productId,title:productTitle(o.post.content),seller:o.post.user.displayName,
        sellerId:o.post.user.id,options:i.optionsLabel??"",variantId:i.variantId,quantity:i.quantity,price:i.price,
      }))) as Line[],
      stocks:orders.map(o=>({postId:o.postId,stock:o.post.stock,variants:o.post.variants.map(v=>({id:v.id,stock:v.stock}))})),
    };
  }
  const successful = (result:{lines:Line[];stocks:Snapshot[]}) => ({
    success:true as const, ...result, url:whatsappOrderUrl(result.lines,reference),
  });
  try {
    const existing = await existingOrder();
    if (existing) return successful(existing);
    const result = await prisma.$transaction(async tx => {
      const lines: Line[] = [];
      const stocks: Snapshot[] = [];
      for (const postId of postIds) {
        // Serialize purchases of this post before reading variant data.
        const locked = await tx.post.updateMany({where:{id:postId},data:{stock:{decrement:0}}});
        if (!locked.count) throw new Error("Cet article ne peut pas être commandé.");
        const post = await tx.post.findUnique({where:{id:postId},include:{variants:true,user:{select:{id:true,displayName:true}}}});
        if (!post || post.userId===buyerId) throw new Error("Cet article ne peut pas être commandé.");
        const requested = items.filter(i=>i.postId===postId).sort((a,b)=>(a.variantId??"").localeCompare(b.variantId??""));
        const quantity = requested.reduce((s,i)=>s+i.quantity,0);
        const variants = publishedVariants(post.variants);
        let totalAmount = 0;
        const orderItems = requested.map(line=>{
          const minimum = minimumOrderQuantity(post.content);
          if (line.quantity < minimum) throw new Error(`Quantité minimale : ${minimum} pièces par variante.`);
          const variant = variants.find(v=>v.id===line.variantId);
          if (post.variants.length ? !variant : line.variantId!==null) throw new Error("Une variante n'est plus disponible.");
          const price = variant ? publishedVariantPrice(variant,post) : productPrice(post);
          if (!Number.isSafeInteger(price) || price<=0 || price!==line.price) throw new Error("Le prix a changé. Actualisez l'article.");
          totalAmount += price * line.quantity;
          return {productId:postId,variantId:variant?.id??null,quantity:line.quantity,price,optionsLabel:variant?optionsLabel(variant.combinations):null,
            color:variant?Object.entries(variant.combinations).find(([k])=>/^(couleur|color)$/i.test(k))?.[1]??null:null};
        });
        if (!Number.isSafeInteger(totalAmount)||totalAmount>2147483647) throw new Error("Montant trop élevé.");
        if (!post.variants.length) {
          const updated = await tx.post.updateMany({where:{id:postId,stock:{gte:quantity}},data:{stock:{decrement:quantity}}});
          if (!updated.count) throw new Error("Stock insuffisant pour cet article.");
        }
        for (const line of orderItems) {
          if (line.variantId) {
            const updatedVariant = await tx.productVariant.updateMany({
              where:{id:line.variantId,postId,stock:{gte:line.quantity}},data:{stock:{decrement:line.quantity}},
            });
            if (!updatedVariant.count) throw new Error("Stock insuffisant pour cette variante.");
          }
        }
        const commission = Math.round(totalAmount * 0.1);
        await tx.order.create({data:{
          id:orderId(postId),userId:buyerId,sellerId:post.userId,postId,quantity,total:totalAmount,totalAmount,commission,
          sellerEarnings:totalAmount-commission,status:"PENDING",paymentMethod:"WHATSAPP",
          customerName:user.displayName||"Client DealCity",customerPhone:"",customerAddress:"À confirmer avec DealCity",
          notes:reference,items:{create:orderItems},
        }});
        const latest = await tx.post.findUniqueOrThrow({where:{id:postId},select:{stock:true,variants:{select:{id:true,stock:true}}}});
        // Keep the global stock in sync with the precise sum of variants.
        const stock = latest.variants.length ? latest.variants.reduce((s,v)=>s+v.stock,0) : latest.stock;
        if (stock!==latest.stock) await tx.post.update({where:{id:postId},data:{stock}});
        stocks.push({postId,stock,variants:latest.variants});
        for (const item of orderItems) {
          const remaining = latest.variants.find(v=>v.id===item.variantId)?.stock;
          lines.push({postId,title:productTitle(post.content),seller:post.user.displayName,sellerId:post.user.id,
            variantId:item.variantId,options:item.optionsLabel??"",quantity:item.quantity,price:item.price,
            ...(remaining!==undefined?{stock:remaining+item.quantity}:{})});
        }
      }
      return {lines,stocks};
    },{timeout:15000});
    revalidatePath("/");
    revalidatePath("/seller/dashboard");
    revalidatePath("/seller/articles");
    for (const postId of postIds) revalidatePath(`/posts/${postId}`);
    return successful(result);
  } catch (error) {
    // A concurrent replay may have committed while this transaction was waiting.
    try { const existing = await existingOrder(); if (existing) return successful(existing); } catch {}
    console.error("Erreur réservation WhatsApp:",error);
    return {success:false as const,error:error instanceof Error && /^(Stock|Cet article|Une variante|Le prix|Quantité minimale|Montant|Cette)/.test(error.message)?error.message:"Impossible d'enregistrer la commande. Réessayez."};
  }
}

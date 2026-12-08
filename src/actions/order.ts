"use server";

import prisma from "@/lib/prisma";
import { validateRequest } from "@/auth";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { optionsLabel, productPrice } from "@/lib/product-options";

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
    const message = error instanceof Error && /^(Stock|Cet article|Une variante|Le prix|Montant)/.test(error.message)
      ? error.message : "Impossible d'enregistrer la commande. Réessayez.";
    return { success: false, error: message };
  }
}

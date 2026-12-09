"use server";

import { extractProductPrice, minimumOrderQuantity, withMinimumOrderQuantity, validateExplicitVariants, variantKey, type VariantInput } from "@/lib/product-options";
import { z } from "zod";

import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";

// --- GESTION DE LA BOUTIQUE ---

interface UpdateShopProps {
  displayName: string;
  bio: string;
}

export async function updateShopSettings({ displayName, bio }: UpdateShopProps) {
  const { user } = await validateRequest();
  if (!user) throw new Error("Non autorisé");

  await prisma.user.update({
    where: { id: user.id },
    data: { displayName, bio },
  });

  revalidatePath("/seller/settings");
}

export async function toggleNotifications(enabled: boolean) {
  const { user } = await validateRequest();
  if (!user) throw new Error("Non autorisé");

  await prisma.user.update({
    where: { id: user.id },
    data: { allowNotifications: enabled },
  });

  revalidatePath("/seller/settings");
}

// --- GESTION DES ARTICLES (POSTS) ---

// LA FONCTION QUI MANQUAIT :
export async function deletePost(postId: string) {
  const { user } = await validateRequest();
  if (!user) throw new Error("Non autorisé");

  // Sécurité : on vérifie que le post appartient bien à l'utilisateur
  const post = await prisma.post.findUnique({
    where: { id: postId },
  });

  if (!post || post.userId !== user.id) {
    throw new Error("Vous n'avez pas l'autorisation de supprimer cet article.");
  }

  await prisma.post.delete({
    where: { id: postId },
  });

  revalidatePath("/seller/posts");
  revalidatePath("/"); // Rafraîchit aussi l'accueil
}

export async function updatePost(postId: string, content: string, republish: boolean = false, minimumQuantity?: number) {
  const { user } = await validateRequest();
  if (!user) throw new Error("Non autorisé");

  const post = await prisma.post.findUnique({ where: { id: postId } });
  if (!post || post.userId !== user.id) throw new Error("Non autorisé");

  await prisma.post.update({
    where: { id: postId },
    data: {
      content: withMinimumOrderQuantity(content, minimumQuantity ?? minimumOrderQuantity(post.content)),
      price: extractProductPrice(content) || post.price,
      // Si republish est true, on met à jour la date pour faire remonter le post
      ...(republish && { createdAt: new Date() }),
    },
  });

  revalidatePath("/seller/posts");
  revalidatePath("/seller/articles");
  revalidatePath(`/posts/${postId}`);
  revalidatePath("/");
}

// Fix the actual combinations on an existing publication without deleting the post.
export async function updatePostVariants(postId: string, input: VariantInput[]) {
  const { user } = await validateRequest();
  if (!user) throw new Error("Non autorisé");
  const variants = z.array(z.object({
    combinations: z.record(z.string(), z.string()),
    price: z.number().int().positive().max(100000000),
    stock: z.number().int().min(0).max(100000000),
  })).min(1).max(100).parse(input);
  const attributes = validateExplicitVariants(variants);
  const price = Math.min(...variants.map(v => v.price));
  const stock = variants.reduce((sum, v) => sum + v.stock, 0);
  await prisma.$transaction(async tx => {
    const post = await tx.post.findUnique({
      where: {id: postId},
      include: {variants: {include: {_count: {select: {orderItems:true}}}}},
    });
    if (!post || post.userId !== user.id) throw new Error("Non autorisé");
    const incoming = new Map(variants.map(v => [variantKey(v.combinations), v]));
    const existing = new Map(post.variants.map(v => [variantKey(v.combinations as Record<string,string>), v]));
    const removed = post.variants.filter(v => !incoming.has(variantKey(v.combinations as Record<string,string>)));
    if (removed.some(v => v._count.orderItems > 0)) {
      throw new Error("Une variante fait partie d'une commande enregistrée. Elle ne peut pas être supprimée.");
    }
    if (removed.length) await tx.productVariant.deleteMany({where:{postId,id:{in:removed.map(v=>v.id)}}});
    for (const v of variants) {
      const old = existing.get(variantKey(v.combinations));
      if (old) await tx.productVariant.update({where:{id:old.id},data:{price:v.price,stock:v.stock}});
      else await tx.productVariant.create({data:{postId,...v}});
    }
    await tx.productAttribute.deleteMany({where:{postId}});
    await tx.productAttribute.createMany({data:attributes.map(attr=>({postId,...attr}))});
    const content = post.content
      .replace(/(^|\n)(\s*PRIX\s*:\s*)[\d\s,._]+(?=FCFA)/i, (_match, start, label)=>`${start}${label}${price} `)
      .replace(/(^|\n)([ \t]*QUANTITÉ GLOBALE\s*:\s*)\d+/i, (_match,start,label)=>`${start}${label}${stock}`);
    await tx.post.update({where:{id:postId},data:{price,stock,content}});
  }, {timeout:15000});
  revalidatePath("/seller/articles");
  revalidatePath("/");
  revalidatePath(`/posts/${postId}`);
}

// --- SUPPRESSION DU COMPTE ---

export async function deleteSellerAccount() {
  const { user } = await validateRequest();
  if (!user) throw new Error("Non autorisé");

  await prisma.$transaction([
    prisma.post.deleteMany({ where: { userId: user.id } }),
    prisma.user.update({
      where: { id: user.id },
      data: { isSeller: false },
    }),
  ]);

  revalidatePath("/");
}
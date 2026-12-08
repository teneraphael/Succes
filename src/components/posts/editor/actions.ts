"use server";

import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import { getPostDataInclude } from "@/lib/types";
import { createPostSchema } from "@/lib/validation";
import { getPostCategory } from "@/lib/post-categories";
import { canPublishForSeller } from "@/lib/seller-creator-access";

import { z } from "zod";
import { extractProductPrice, generateCombinations, variantKey, type ProductAttributeInput, type VariantInput } from "@/lib/product-options";

interface SubmitPostInput {
  category?: string;
  content: string;
  mediaIds: string[];
  stock: number;
  city?: string;
  neighborhood?: string;
  targetUserId?: string;
  attributes?: ProductAttributeInput[];
  variants?: VariantInput[];
}

const integer = z.number().int().min(0).max(100000000);
const attributesSchema = z.array(z.object({
  name: z.string().trim().min(1).max(50),
  values: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
})).max(5);
const variantsSchema = z.array(z.object({
  combinations: z.record(z.string(), z.string()),
  price: integer.positive(),
  stock: integer,
})).max(100);

export async function submitPost(input: SubmitPostInput) {
  const { user: loggedInUser } = await validateRequest();
  if (!loggedInUser) throw new Error("Non autorisé : Veuillez vous connecter.");

  const { content, mediaIds } = createPostSchema.parse({
    content: input.content,
    mediaIds: input.mediaIds,
  });

  const publishingForSeller = !!input.targetUserId && input.targetUserId !== "me";
  if (publishingForSeller && !canPublishForSeller(loggedInUser)) {
    throw new Error("Vous n'êtes pas autorisé à publier pour un vendeur.");
  }
  if (publishingForSeller) {
    const seller = await prisma.user.findFirst({
      where: { id: input.targetUserId, isPioneer: true }, select: { id: true },
    });
    if (!seller) throw new Error("Vendeur introuvable.");
  }
  const finalAuthorId = publishingForSeller ? input.targetUserId! : loggedInUser.id;

  const attributes = attributesSchema.parse(input.attributes ?? []);
  if (new Set(attributes.map(a => a.name.toLowerCase())).size !== attributes.length ||
      attributes.some(a => new Set(a.values.map(v => v.toLowerCase())).size !== a.values.length)) {
    throw new Error("Les noms et valeurs des variantes doivent être uniques.");
  }
  const variants = variantsSchema.parse(input.variants ?? []);
  const expected = generateCombinations(attributes).map(variantKey);
  if (variants.length !== expected.length || new Set(variants.map(v => variantKey(v.combinations))).size !== expected.length ||
      variants.some(v => !expected.includes(variantKey(v.combinations)))) {
    throw new Error("Chaque combinaison doit avoir un prix et un stock.");
  }
  const basePrice = variants.length ? Math.min(...variants.map(v => v.price)) : extractProductPrice(content);
  if (!Number.isInteger(basePrice) || basePrice <= 0 || basePrice > 100000000) throw new Error("Prix invalide.");
  const validatedStock = integer.parse(variants.length ? variants.reduce((sum, v) => sum + v.stock, 0) : input.stock);

  const newPost = await prisma.$transaction(async (tx) => {
    // 1. Création du Post avec la ville et le quartier
    const post = await tx.post.create({
      data: {
        content,
        category: getPostCategory(input.category),
        userId: finalAuthorId,
        stock: validatedStock,
        price: basePrice,
        city: input.city || null,                 // 👈 Enregistré en base
        neighborhood: input.neighborhood || null, // 👈 Enregistré en base
        attachments: {
          connect: mediaIds.map((id) => ({ id })),
        },
      },
    });

    if (attributes.length) {
      await tx.productAttribute.createMany({ data: attributes.map(attr => ({ postId: post.id, ...attr })) });
      await tx.productVariant.createMany({ data: variants.map(variant => ({ postId: post.id, ...variant })) });
    }
    return post;
  }, { timeout: 15000 });

  return await prisma.post.findUnique({
    where: { id: newPost.id },
    include: getPostDataInclude(loggedInUser.id),
  });
}

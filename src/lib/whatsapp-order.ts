import { productTitle } from "./product-options";

type Seller = {
  id: string;
  displayName: string;
  phoneNumber?: string | null;
  whatsappUrl?: string | null;
};
type ProductContact = { content: string; user: Seller };

export function cameroonWhatsAppNumber(value?: string | null): string | null {
  if (!value) return null;
  let input = value.trim();
  const link = input.match(
    /^(?:https?:\/\/)?(?:www\.)?(?:wa\.me\/(\+?\d+)|(?:api|web)\.whatsapp\.com\/send\?[^#]*?phone=(\+?\d+))(?:[?&#].*)?$/i,
  );
  if (link) input = link[1] || link[2];
  if (!/^[+\d\s().-]+$/.test(input)) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("00237")) digits = digits.slice(2);
  if (/^[26]\d{8}$/.test(digits)) digits = "237" + digits;
  return /^237[26]\d{8}$/.test(digits) ? digits : null;
}

export function sellerWhatsApp(post: ProductContact) {
  const published = post.content.match(
    /(?:^|\n)[ \t]*WHATSAPP[ \t]*:[ \t]*([^\n]+)/i,
  )?.[1];
  return (
    cameroonWhatsAppNumber(published) ??
    cameroonWhatsAppNumber(post.user.phoneNumber) ??
    cameroonWhatsAppNumber(post.user.whatsappUrl)
  );
}

// All purchase requests go to DealCity, never to an individual seller.
export const DEALCITY_WHATSAPP_NUMBER = "237687305263";

export function createOrderReference() {
  return (
    "DC-" +
    Date.now().toString(36).toUpperCase() +
    "-" +
    crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()
  );
}

export type WhatsAppOrderLine = {
  postId: string;
  title: string;
  seller: string;
  sellerId?: string;
  options: string;
  variantId?: string | null;
  stock?: number;
  quantity: number;
  price: number;
};
export function whatsappOrderUrl(
  lines: WhatsAppOrderLine[],
  reference: string,
  en = false,
) {
  if (
    !reference ||
    !lines.length ||
    lines.some(
      (l) =>
        !Number.isSafeInteger(l.quantity) ||
        l.quantity < 1 ||
        !Number.isSafeInteger(l.price) ||
        l.price <= 0,
    )
  )
    return null;
  const money = (n: number) =>
    n.toLocaleString(en ? "en-GB" : "fr-FR") + " FCFA";
  const details = lines.flatMap((l, i) => [
    `${i + 1}. ${l.title}`,
    `${en ? "Seller" : "Vendeur"} : ${l.seller || (en ? "Not specified" : "Non renseigné")}`,
    ...(l.sellerId
      ? [`${en ? "Seller ID" : "ID vendeur"} : ${l.sellerId}`]
      : []),
    ...(l.options ? [l.options] : []),
    ...(l.variantId ? [`${en ? "Variant ID" : "ID variante"} : ${l.variantId}`] : []),
    ...(l.variantId && Number.isSafeInteger(l.stock) ? [`${en ? "Stock at selection" : "Stock lors de la sélection"} : ${l.stock}`] : []),
    `${en ? "Quantity" : "Quantité"} : ${l.quantity}`,
    `${en ? "Unit price" : "Prix unitaire"} : ${money(l.price)}`,
    `${en ? "Subtotal" : "Sous-total"} : ${money(l.price * l.quantity)}`,
    `https://dealcity.app/posts/${encodeURIComponent(l.postId)}`,
    "",
  ]);
  const message = [
    en
      ? "Hello! I would like to order on DealCity:"
      : "Bonjour ! Je souhaite commander sur DealCity :",
    `${en ? "Order reference" : "Référence commande"} : ${reference}`,
    "",
    ...details,
    `Total : ${money(lines.reduce((sum, l) => sum + l.price * l.quantity, 0))}`,
    "",
    en
      ? "Please confirm availability, delivery and payment arrangements. Thank you!"
      : "Merci de me confirmer la disponibilité et les modalités de livraison et de paiement.",
  ].join("\n");
  return `https://wa.me/${DEALCITY_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function orderLine(
  post: { id: string; content: string; user: Seller },
  quantity: number,
  price: number,
  options: string,
  variant?: { variantId: string; stock: number },
): WhatsAppOrderLine {
  return {
    postId: post.id,
    title: productTitle(post.content),
    seller: post.user.displayName,
    sellerId: post.user.id,
    quantity,
    price,
    options,
    ...variant,
  };
}

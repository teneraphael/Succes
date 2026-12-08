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

export type WhatsAppOrderLine = {
  postId: string;
  title: string;
  options: string;
  quantity: number;
  price: number;
};
export function whatsappOrderUrl(
  phone: string,
  lines: WhatsAppOrderLine[],
  en = false,
) {
  const number = cameroonWhatsAppNumber(phone);
  if (
    !number ||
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
    ...(l.options ? [l.options] : []),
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
    "",
    ...details,
    `Total : ${money(lines.reduce((sum, l) => sum + l.price * l.quantity, 0))}`,
    "",
    en
      ? "Please confirm availability, delivery and payment arrangements. Thank you!"
      : "Merci de me confirmer la disponibilité et les modalités de livraison et de paiement.",
  ].join("\n");
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function orderLine(
  post: { id: string; content: string },
  quantity: number,
  price: number,
  options: string,
): WhatsAppOrderLine {
  return {
    postId: post.id,
    title: productTitle(post.content),
    quantity,
    price,
    options,
  };
}

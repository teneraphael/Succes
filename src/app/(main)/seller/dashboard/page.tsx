import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import { getPostDataInclude, getUserDataSelect } from "@/lib/types";
import { redirect } from "next/navigation";
import SellerDashboard from "./SellerDashboard";
import { Metadata } from "next";
import { productTitle } from "@/lib/product-options";

export const metadata: Metadata = {
  title: "Tableau de Bord — DealCity",
};

export default async function Page() {
  const { user: sessionUser } = await validateRequest();
  if (!sessionUser) redirect("/login");

  const fullUser = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: getUserDataSelect(sessionUser.id),
  });

  if (!fullUser || !fullUser.isSeller) redirect("/");

  const sellerPosts = await prisma.post.findMany({
    where: { userId: fullUser.id },
    include: getPostDataInclude(fullUser.id),
    orderBy: { createdAt: "desc" },
  });

  // ✅ Stats mensuelles calculées côté serveur pour le dashboard
  const now = new Date();
  const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

  const postIds = sellerPosts.map((p) => p.id);

  const [
    viewsThisMonth,
    viewsLastMonth,
    ordersThisMonth,
    ordersLastMonth,
    likesThisMonth,
    likesLastMonth,
    commentsThisMonth,
    commentsLastMonth,
  ] = await Promise.all([
    // Vues ce mois
    prisma.userInteraction.count({
      where: { postId: { in: postIds }, type: "VIEW", createdAt: { gte: startOfCurrentMonth } },
    }),
    // Vues mois précédent
    prisma.userInteraction.count({
      where: { postId: { in: postIds }, type: "VIEW", createdAt: { gte: startOfLastMonth, lte: endOfLastMonth } },
    }),
    prisma.order.count({ where: { sellerId: fullUser.id, createdAt: { gte: startOfCurrentMonth } } }),
    prisma.order.count({ where: { sellerId: fullUser.id, createdAt: { gte: startOfLastMonth, lte: endOfLastMonth } } }),
    // Likes ce mois
    prisma.userInteraction.count({
      where: { postId: { in: postIds }, type: "FAVORITE", createdAt: { gte: startOfCurrentMonth } },
    }),
    // Likes mois précédent
    prisma.userInteraction.count({
      where: { postId: { in: postIds }, type: "FAVORITE", createdAt: { gte: startOfLastMonth, lte: endOfLastMonth } },
    }),
    // Commentaires ce mois
    prisma.comment.count({
      where: { postId: { in: postIds }, createdAt: { gte: startOfCurrentMonth } },
    }),
    // Commentaires mois précédent
    prisma.comment.count({
      where: { postId: { in: postIds }, createdAt: { gte: startOfLastMonth, lte: endOfLastMonth } },
    }),
  ]);

  // ✅ Calcul variation %
  const calcVariation = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
  };

  const monthlyStats = {
    views: { current: viewsThisMonth, previous: viewsLastMonth, variation: calcVariation(viewsThisMonth, viewsLastMonth) },
    orders: { current: ordersThisMonth, previous: ordersLastMonth, variation: calcVariation(ordersThisMonth, ordersLastMonth) },
    likes: { current: likesThisMonth, previous: likesLastMonth, variation: calcVariation(likesThisMonth, likesLastMonth) },
    comments: { current: commentsThisMonth, previous: commentsLastMonth, variation: calcVariation(commentsThisMonth, commentsLastMonth) },
    totalViews: sellerPosts.reduce((acc, p) => acc + (p.views || 0), 0),
    totalLikes: sellerPosts.reduce((acc, p) => acc + p._count.likes, 0),
    totalProducts: sellerPosts.length,
  };

  const orders = await prisma.order.findMany({
    where: { sellerId: fullUser.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true, status: true, customerName: true, customerPhone: true,
      customerAddress: true, totalAmount: true, createdAt: true,
      post: { select: { content: true } },
      items: { select: { id: true, quantity: true, price: true, optionsLabel: true } },
    },
  });

  return <>
    <section className="mb-6 space-y-3 rounded-2xl border bg-card p-4" aria-label="Commandes reçues">
      <h2 className="text-lg font-bold">Commandes reçues</h2>
      {!orders.length && <p className="text-sm text-muted-foreground">Aucune commande pour le moment.</p>}
      {orders.map(order => <article key={order.id} className="space-y-2 rounded-xl border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">{productTitle(order.post.content)}</h3>
          <span className="rounded-full bg-muted px-2 py-1 text-xs">{order.status === "PENDING" ? "En attente" : order.status}</span>
        </div>
        <p className="text-xs text-muted-foreground">{order.createdAt.toLocaleString("fr-FR", { timeZone: "Africa/Douala" })} · {order.id}</p>
        {order.items.map(item => <p key={item.id} className="text-sm">{item.quantity} × {item.price.toLocaleString("fr-FR")} FCFA {item.optionsLabel && `— ${item.optionsLabel}`}</p>)}
        <p className="font-bold text-[#6ab344]">{order.totalAmount.toLocaleString("fr-FR")} FCFA</p>
        <div className="space-y-1 border-t pt-2 text-sm">
          <p><strong>Client :</strong> {order.customerName}</p>
          <p><strong>Téléphone :</strong> <a className="underline" href={`tel:${order.customerPhone.replace(/[^+\d]/g, "")}`}>{order.customerPhone}</a></p>
          <p><strong>Livraison :</strong> {order.customerAddress}</p>
        </div>
      </article>)}
    </section>
    <SellerDashboard posts={sellerPosts} user={fullUser} monthlyStats={monthlyStats} />
  </>;
}
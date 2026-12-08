import { catalogueFilters } from "@/lib/catalogue-filter";
import { validateRequest } from "@/auth";
import prisma from "@/lib/prisma";
import { homeFeedVideoFilter } from "@/lib/feed-video-filter";
import {
  getPostDataInclude,
  PostsPage,
} from "@/lib/types";
import { NextRequest } from "next/server";

const PAGE_SIZE = 10;

// Chaque candidat parcouru doit être renvoyé avant de déplacer le curseur.
const CANDIDATE_SIZE = 30;

/* =========================================================
   POIDS DES ACTIONS
========================================================= */

const INTERACTION_WEIGHTS: Record<
  string,
  number
> = {
  IMPRESSION: 0.1,

  VIEW: 2,

  LIKE: 8,

  COMMENT: 12,

  FAVORITE: 15,

  CHAT: 25,

  PROFILE_VIEW: 8,

  ORDER_STARTED: 35,

  ORDER_COMPLETED: 60,
};

/* =========================================================
   PROFIL UTILISATEUR
========================================================= */

type UserProfile = {
  categoryScores: Record<string, number>;

  sellerScores: Record<string, number>;

  recentlyViewedPostIds: string[];
};

/* =========================================================
   NORMALISATION TEXTE
========================================================= */

function normalize(value?: string | null) {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/* =========================================================
   DÉCROISSANCE TEMPORELLE
========================================================= */

function getTimeMultiplier(
  createdAt: Date
) {
  const ageDays =
    (Date.now() -
      createdAt.getTime()) /
    (1000 * 60 * 60 * 24);

  return Math.max(
    0.2,
    Math.exp(-ageDays / 60)
  );
}

/* =========================================================
   CONSTRUIRE LE PROFIL UTILISATEUR
========================================================= */

async function getUserProfile(
  userId: string
): Promise<UserProfile> {
  const [
    interactions,
    bookmarks,
    orders,
    following,
  ] = await Promise.all([
    prisma.userInteraction.findMany({
      where: {
        userId,

        postId: {
          not: null,
        },
      },

      select: {
        postId: true,
        type: true,
        duration: true,
        createdAt: true,

        post: {
          select: {
            category: true,
            userId: true,
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 300,
    }),

    prisma.bookmark.findMany({
      where: {
        userId,
      },

      select: {
        post: {
          select: {
            category: true,
            userId: true,
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 100,
    }),

    prisma.order.findMany({
      where: {
        userId,
      },

      select: {
        status: true,

        post: {
          select: {
            category: true,
            userId: true,
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },

      take: 50,
    }),

    prisma.follow.findMany({
      where: {
        followerId: userId,
      },

      select: {
        followingId: true,
      },
    }),
  ]);

  const categoryScores:
    Record<string, number> = {};

  const sellerScores:
    Record<string, number> = {};

  const recentlyViewedPostIds: string[] =
    [];

  function addInterest(
    category: string,
    sellerId: string,
    weight: number
  ) {
    if (
      category &&
      category !== "DIVERS"
    ) {
      categoryScores[category] =
        (categoryScores[category] || 0) +
        weight;
    }

    sellerScores[sellerId] =
      (sellerScores[sellerId] || 0) +
      weight * 0.35;
  }

  /* =========================
     INTERACTIONS
  ========================= */

  interactions.forEach((interaction) => {
    if (!interaction.post) return;

    let weight =
      INTERACTION_WEIGHTS[
        interaction.type
      ] || 1;

    if (
      interaction.type === "VIEW" &&
      interaction.duration
    ) {
      if (interaction.duration >= 10) {
        weight *= 2;
      }

      if (interaction.duration >= 30) {
        weight *= 1.5;
      }
    }

    weight *= getTimeMultiplier(
      interaction.createdAt
    );

    addInterest(
      interaction.post.category,
      interaction.post.userId,
      weight
    );

    if (
      interaction.type === "VIEW" &&
      interaction.postId &&
      recentlyViewedPostIds.length < 30
    ) {
      recentlyViewedPostIds.push(
        interaction.postId
      );
    }
  });

  /* =========================
     FAVORIS
  ========================= */

  bookmarks.forEach((bookmark) => {
    addInterest(
      bookmark.post.category,
      bookmark.post.userId,
      20
    );
  });

  /* =========================
     COMMANDES
  ========================= */

  orders.forEach((order) => {
    let weight = 35;

    if (
      order.status === "COMPLETED" ||
      order.status === "DELIVERED"
    ) {
      weight = 60;
    }

    addInterest(
      order.post.category,
      order.post.userId,
      weight
    );
  });

  /* =========================
     FOLLOW
  ========================= */

  following.forEach((follow) => {
    sellerScores[follow.followingId] =
      (sellerScores[follow.followingId] || 0) +
      25;
  });

  return {
    categoryScores,
    sellerScores,

    recentlyViewedPostIds: [
      ...new Set(recentlyViewedPostIds),
    ],
  };
}

/* =========================================================
   FRAÎCHEUR
========================================================= */

function getFreshnessScore(
  createdAt: Date
) {
  const hours =
    (Date.now() -
      createdAt.getTime()) /
    (1000 * 60 * 60);

  return Math.exp(-hours / 120) * 25;
}

/* =========================================================
   POPULARITÉ
========================================================= */

function getPopularityScore(post: any) {
  const views = post.views || 0;

  const likes =
    post._count?.likes || 0;

  const comments =
    post._count?.comments || 0;

  const orders =
    post._count?.orders || 0;

  return (
    Math.log1p(views) * 1 +
    Math.log1p(likes) * 4 +
    Math.log1p(comments) * 5 +
    Math.log1p(orders) * 10
  );
}

/* =========================================================
   SCORE
========================================================= */

function calculateScore(
  post: any,

  profile: UserProfile,

  userCity?: string | null,

  userNeighborhood?: string | null
) {
  let score = 0;

  /* =========================
     CATÉGORIE
  ========================= */

  const categoryScore =
    profile.categoryScores[
      post.category
    ] || 0;

  score += Math.min(
    categoryScore * 2,
    55
  );

  /* =========================
     VENDEUR
  ========================= */

  const sellerScore =
    profile.sellerScores[
      post.userId
    ] || 0;

  score += Math.min(
    sellerScore,
    40
  );

  /* =========================
     LOCALISATION
  ========================= */

  if (
    userNeighborhood &&
    post.neighborhood &&
    normalize(userNeighborhood) ===
      normalize(post.neighborhood)
  ) {
    score += 20;

  } else if (
    userCity &&
    post.city &&
    normalize(userCity) ===
      normalize(post.city)
  ) {
    score += 12;
  }

  /* =========================
     POPULARITÉ
  ========================= */

  score += getPopularityScore(post);

  /* =========================
     FRAÎCHEUR
  ========================= */

  score += getFreshnessScore(
    post.createdAt
  );

  return score;
}

/* =========================================================
   DIVERSIFICATION
========================================================= */

function diversifyPosts(
  scoredPosts: any[],
  limit: number
) {
  const result: any[] = [];
  const sellerCount = new Map<string, number>();
  const categoryCount = new Map<string, number>();
  const selectedIds = new Set<string>();

  // Un passage par vendeur d'abord. Un second uniquement si le groupe manque
  // de vendeurs distincts ; ne jamais remplir la page avec un seul vendeur.
  for (const sellerLimit of [1, 2]) {
    for (const item of scoredPosts) {
      if (result.length >= limit) break;
      const { id, userId, category } = item.post;
      if (selectedIds.has(id) || (sellerCount.get(userId) || 0) >= sellerLimit) continue;
      if (category !== "DIVERS" && (categoryCount.get(category) || 0) >= 4) continue;
      // Même au second passage, espacer les publications du même vendeur.
      if (result[result.length - 1]?.post.userId === userId) continue;
      result.push(item);
      selectedIds.add(id);
      sellerCount.set(userId, (sellerCount.get(userId) || 0) + 1);
      categoryCount.set(category, (categoryCount.get(category) || 0) + 1);
    }
  }

  return result;
}

/* =========================================================
   API
========================================================= */

export async function GET(
  req: NextRequest
) {
  try {
    const { user } =
      await validateRequest();

    const city =
      req.nextUrl.searchParams
        .get("city")
        ?.trim();

    const neighborhood =
      req.nextUrl.searchParams
        .get("neighborhood")
        ?.trim();

    /**
     * Cursor de pagination.
     */
    const cursor =
      req.nextUrl.searchParams.get("cursor");

    const where: any = {
      ...homeFeedVideoFilter,
      ...catalogueFilters(req.nextUrl.searchParams),
      ...(user
        ? {
            userId: {
              not: user.id,
            },
          }
        : {}),
    };

    /* =========================
       FILTRES
    ========================= */

    if (city) {
      where.city = {
        equals: city,
        mode: "insensitive",
      };
    }

    if (neighborhood) {
      where.neighborhood = {
        contains: neighborhood,
        mode: "insensitive",
      };
    }

    if (req.nextUrl.searchParams.get("category") || req.nextUrl.searchParams.get("product") || req.nextUrl.searchParams.get("variant")) {
      const posts = await prisma.post.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        cursor: cursor ? { id: cursor } : undefined,
        skip: cursor ? 1 : 0,
        take: PAGE_SIZE + 1,
        include: getPostDataInclude(user?.id),
      });
      return Response.json({ posts: posts.slice(0, PAGE_SIZE), nextCursor: posts.length > PAGE_SIZE ? posts[PAGE_SIZE - 1].id : null } satisfies PostsPage);
    }

    /* =====================================================
       PROFIL UTILISATEUR
    ===================================================== */

    const [profile, currentUser] = user
      ? await Promise.all([
          getUserProfile(user.id),
          prisma.user.findUnique({
            where: { id: user.id },
            select: { city: true, neighborhood: true },
          }),
        ])
      : [{ categoryScores: {}, sellerScores: {}, recentlyViewedPostIds: [] } as UserProfile, null];

    /**
     * On évite les posts récemment vus,
     * mais seulement sur la première page.
     */
    if (
      !cursor &&
      profile.recentlyViewedPostIds.length
    ) {
      where.id = {
        notIn:
          profile.recentlyViewedPostIds,
      };
    }

    /* =====================================================
       CANDIDATS
    ===================================================== */

    const candidates =
      await prisma.post.findMany({
        where,
        select: {
          id: true,
          userId: true,
          category: true,
          city: true,
          neighborhood: true,
          views: true,
          createdAt: true,
          _count: { select: { likes: true, comments: true, orders: true } },
        },

        orderBy: [
          {
            createdAt: "desc",
          },
          {
            id: "desc",
          },
        ],

        take: CANDIDATE_SIZE + 1,

        cursor: cursor
          ? { id: cursor }
          : undefined,

        skip: cursor ? 1 : 0,
      });

    /**
     * Vérifie s'il reste encore des candidats.
     */
    const hasMore =
      candidates.length > CANDIDATE_SIZE;

    const candidatesToScore =
      candidates.slice(
        0,
        CANDIDATE_SIZE
      );

    /* =====================================================
       SCORING
    ===================================================== */

    const scoredPosts =
      candidatesToScore.map((post) => ({
        post,

        score: calculateScore(
          post,
          profile,
          currentUser?.city,
          currentUser?.neighborhood
        ),
      }));

    scoredPosts.sort(
      (a, b) => b.score - a.score
    );

    /* =====================================================
       DIVERSIFICATION
    ===================================================== */

    const diversified =
      diversifyPosts(
        scoredPosts,
        PAGE_SIZE
      );

    /**
     * Cursor basé sur le dernier candidat
     * récupéré, pas sur le dernier post
     * recommandé.
     */
    const nextCursor =
      hasMore
        ? candidatesToScore[
            candidatesToScore.length - 1
          ]?.id || null
        : null;

    const selectedIds = diversified.map((item) => item.post.id);
    const selectedPosts = selectedIds.length
      ? await prisma.post.findMany({
          where: { id: { in: selectedIds } },
          include: getPostDataInclude(user?.id),
        })
      : [];
    const postsById = new Map(selectedPosts.map((post) => [post.id, post]));

    return Response.json({
      posts: selectedIds.map((id) => postsById.get(id)).filter((post): post is NonNullable<typeof post> => Boolean(post)),

      nextCursor,
    } satisfies PostsPage);

  } catch (error) {
    console.error(
      "ERREUR FOR YOU:",
      error
    );

    return Response.json(
      { error: "Impossible de charger le fil. Veuillez réessayer." },
      { status: 500 },
    );
  }
}

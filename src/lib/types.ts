import { Prisma } from "@prisma/client";

/**
 * Définit la sélection des champs pour les objets User.
 */
export function getUserDataSelect(loggedInUserId?: string) {
  return {
    id: true,
    username: true,
    displayName: true,
    avatarUrl: true,
    coverUrl: true,
    bio: true,
    isSeller: true,
    isPioneer: true,
    tiktokUrl: true,
    instagramUrl: true,
    whatsappUrl: true,
    phoneNumber: true,
    isVerified: true,
    allowNotifications: true,
    createdAt: true,
    followers: {
      where: {
        followerId: loggedInUserId || "ANONYMOUS_USER",
      },
      select: {
        followerId: true,
        followingId: true,
      },
    },
    _count: {
      select: {
        posts: true,
        followers: true,
        sales: true,
      },
    },
  } satisfies Prisma.UserSelect;
}

export type UserData = Prisma.UserGetPayload<{
  select: ReturnType<typeof getUserDataSelect>;
}>;

/**
 * Définit les relations incluses pour les objets Post.
 */
export function getPostDataInclude(loggedInUserId?: string) {
  return {
    user: {
      select: getUserDataSelect(loggedInUserId),
    },
    attachments: true,
    attributes: true,
    variants: true,
    likes: {
      where: {
        userId: loggedInUserId || "ANONYMOUS_USER",
      },
      select: {
        userId: true,
        postId: true,
      },
    },
    bookmarks: {
      where: {
        userId: loggedInUserId || "ANONYMOUS_USER",
      },
      select: {
        id: true,
        userId: true,
        postId: true,
        createdAt: true,
      },
    },
    _count: {
      select: {
        likes: true,
        comments: true,
        orders: true,
      },
    },
  } satisfies Prisma.PostInclude;
}

export type PostData = Prisma.PostGetPayload<{
  include: ReturnType<typeof getPostDataInclude>;
}>;

export interface PostsPage {
  posts: PostData[];
  nextCursor: string | null;
}

/**
 * Gestion des commentaires
 */
export function getCommentDataInclude(loggedInUserId?: string) {
  return {
    user: {
      select: getUserDataSelect(loggedInUserId),
    },
  } satisfies Prisma.CommentInclude;
}

export type CommentData = Prisma.CommentGetPayload<{
  include: ReturnType<typeof getCommentDataInclude>;
}>;

export interface CommentsPage {
  comments: CommentData[];
  previousCursor: string | null;
}

/**
 * Notifications
 */
export const notificationsInclude = {
  issuer: {
    select: {
      username: true,
      displayName: true,
      avatarUrl: true,
    },
  },
  post: {
    select: {
      content: true,
      attachments: true,
    },
  },
} satisfies Prisma.NotificationInclude;

export type NotificationData = Prisma.NotificationGetPayload<{
  include: typeof notificationsInclude;
}>;

export interface NotificationsPage {
  notifications: NotificationData[];
  nextCursor: string | null;
}

// Interfaces utilitaires pour le Frontend
export interface FollowerInfo {
  followers: number;
  isFollowedByUser: boolean;
}

export interface LikeInfo {
  likes: number;
  isLikedByUser: boolean;
}

export interface BookmarkInfo {
  isBookmarkedByUser: boolean;
}

export interface NotificationCountInfo {
  unreadCount: number;
}

export interface MessageCountInfo {
  unreadCount: number;
}
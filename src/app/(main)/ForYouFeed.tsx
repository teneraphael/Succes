"use client";

import InfiniteScrollContainer from "@/components/InfiniteScrollContainer";
import Post from "@/components/posts/Post";
import kyInstance from "@/lib/ky";
import { HTTPError } from "ky";
import { PostsPage } from "@/lib/types";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, ShoppingBag } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";

interface ForYouFeedProps {
  userId?: string;
  city?: string;
  neighborhood?: string;
  category?: string;
  product?: string;
  variant?: string;
}

export default function ForYouFeed({
  userId,
  city,
  neighborhood,
  category,
  product,
  variant,
}: ForYouFeedProps) {
  const { t } = useLanguage();

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetching,
    isFetchingNextPage,
    status,
    error,
    refetch,
  } = useInfiniteQuery({
    queryKey: [
      "post-feed",
      "for-you",
      userId ?? "anonymous",
      city ?? "all",
      neighborhood ?? "all",
      category ?? "all",
      product ?? "",
      variant ?? "",
    ],

    queryFn: ({ pageParam }) =>
      kyInstance
        .get("/api/posts/for-you", {
          retry: 0,
          searchParams: {
            ...(pageParam ? { cursor: pageParam } : {}),
            ...(city ? { city } : {}),
            ...(neighborhood ? { neighborhood } : {}),
            ...(category ? { category } : {}),
            ...(product ? { product } : {}),
            ...(variant ? { variant } : {}),
          },
        })
        .json<PostsPage>(),

    initialPageParam: null as string | null,

    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,

    retry: 1,

    staleTime: 1000 * 60 * 5,
    gcTime: 1000 * 60 * 10,

    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });

  const posts =
    data?.pages.flatMap((page) => page.posts) || [];

  if (status === "pending") {
    return (
      <div className="space-y-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-3xl border border-border/40 bg-card p-5 space-y-4 animate-pulse"
          >
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-full bg-muted shrink-0" />

              <div className="space-y-1.5 flex-1">
                <div className="h-3 bg-muted rounded w-1/3" />
                <div className="h-2 bg-muted rounded w-1/4" />
              </div>
            </div>

            <div className="h-48 bg-muted rounded-2xl" />

            <div className="space-y-2">
              <div className="h-3 bg-muted rounded w-2/3" />
              <div className="h-3 bg-muted rounded w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-4">
        <div className="size-14 rounded-2xl bg-[#4a90e2]/10 border border-[#4a90e2]/20 flex items-center justify-center">
          <RefreshCw className="size-6 text-[#4a90e2]" />
        </div>

        <div className="text-center space-y-1.5">
          <p className="font-black text-foreground text-sm uppercase tracking-tight">
            {t.error_loading}
          </p>

          <p className="text-xs text-muted-foreground font-medium">
            {error instanceof HTTPError && error.response.status >= 500
              ? "Le serveur rencontre un problème temporaire. Réessayez dans un instant."
              : "Vérifiez votre connexion Internet, puis réessayez."}
          </p>
        </div>

        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#4a90e2]/10 hover:bg-[#4a90e2]/20 border border-[#4a90e2]/20 text-[#4a90e2]"
        >
          <RefreshCw
            className={`size-3.5 ${
              isFetching ? "animate-spin" : ""
            }`}
          />

          <span className="text-[10px] font-black uppercase tracking-widest">
            {isFetching ? t.loading : t.retry}
          </span>
        </button>
      </div>
    );
  }

  if (status === "success" && !posts.length) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <div className="size-16 rounded-2xl bg-[#4a90e2]/10 border border-[#4a90e2]/20 flex items-center justify-center">
          <ShoppingBag className="size-7 text-[#4a90e2]" />
        </div>

        <div className="text-center space-y-1.5">
          <p className="font-black text-foreground text-sm uppercase tracking-tight">
            {t.no_posts}
          </p>

          <p className="text-xs text-muted-foreground font-medium max-w-[220px] leading-relaxed">
            {t.private_section_desc}
          </p>
        </div>
      </div>
    );
  }

  return (
    <InfiniteScrollContainer
      className="space-y-5"
      onBottomReached={() => {
        if (
          hasNextPage &&
          !isFetchingNextPage
        ) {
          fetchNextPage();
        }
      }}
    >
      {posts.map((post) => (
        <Post key={post.id} post={post} />
      ))}

      {isFetchingNextPage && (
        <div className="flex items-center justify-center gap-2 py-5">
          <Loader2 className="size-4 animate-spin text-[#4a90e2]" />

          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            {t.loading}
          </span>
        </div>
      )}

      {!hasNextPage && posts.length > 0 && (
        <div className="text-center py-8">
          <span className="text-[10px] font-bold text-muted-foreground">
            Vous avez vu toutes les publications disponibles
          </span>
        </div>
      )}
    </InfiniteScrollContainer>
  );
}

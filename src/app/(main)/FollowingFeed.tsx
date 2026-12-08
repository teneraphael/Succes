"use client";

import InfiniteScrollContainer from "@/components/InfiniteScrollContainer";
import Post from "@/components/posts/Post";
import kyInstance from "@/lib/ky";
import { PostsPage } from "@/lib/types";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, Users } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { useSearchParams } from "next/navigation";

export default function FollowingFeed() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();

  const city = searchParams.get("city") || undefined;
  const neighborhood = searchParams.get("neighborhood") || undefined;
  const category = searchParams.get("category") || undefined;
  const product = searchParams.get("product") || undefined;
  const variant = searchParams.get("variant") || undefined;

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetching,
    isFetchingNextPage,
    status,
    refetch,
  } = useInfiniteQuery({
    // ✅ On ajoute city et neighborhood dans la queryKey pour refetch automatiquement si les filtres changent
    queryKey: ["post-feed", "following", { city, neighborhood, category, product, variant }],
    queryFn: ({ pageParam }) => {
      const searchParamsObj: Record<string, string> = {};
      if (pageParam) searchParamsObj.cursor = pageParam;
      if (city) searchParamsObj.city = city;
      if (neighborhood) searchParamsObj.neighborhood = neighborhood;
      if (category) searchParamsObj.category = category;
      if (product) searchParamsObj.product = product;
      if (variant) searchParamsObj.variant = variant;

      return kyInstance
        .get("/api/posts/following", { searchParams: searchParamsObj })
        .json<PostsPage>();
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
  });

  const posts = data?.pages.flatMap((page) => page.posts) || [];

  // ✅ Skeleton
  if (status === "pending") {
    return (
      <div className="space-y-5">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-3xl border border-border/40 bg-card p-5 space-y-4 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-full bg-muted shrink-0" />
              <div className="space-y-1.5 flex-1">
                <div className="h-3 bg-muted rounded w-1/3" />
                <div className="h-2 bg-muted rounded w-1/4" />
              </div>
            </div>
            <div className="h-40 bg-muted rounded-2xl" />
            <div className="space-y-2">
              <div className="h-3 bg-muted rounded w-2/3" />
              <div className="h-3 bg-muted rounded w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  // ✅ Erreur traduite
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
            Vérifiez votre connexion Internet, puis réessayez.
          </p>
        </div>
        <button
          onClick={() => refetch()}
          className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#4a90e2]/10 hover:bg-[#4a90e2]/20 border border-[#4a90e2]/20 hover:border-[#4a90e2]/40 text-[#4a90e2] transition-all active:scale-95"
        >
          <RefreshCw className="size-3.5" />
          <span className="text-[10px] font-black uppercase tracking-widest">
            {t.retry}
          </span>
        </button>
      </div>
    );
  }

  // ✅ État vide traduit
  if (status === "success" && !posts.length && !hasNextPage) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <div className="relative">
          <div className="size-16 rounded-2xl bg-[#4a90e2]/10 border border-[#4a90e2]/20 flex items-center justify-center">
            <Users className="size-7 text-[#4a90e2]" />
          </div>
          <div className="absolute -top-1 -right-1 size-4 rounded-full bg-[#6ab344] border-2 border-card" />
        </div>
        <div className="text-center space-y-1.5">
          <p className="font-black text-foreground text-sm uppercase tracking-tight">
            {t.no_posts}
          </p>
          <p className="text-xs text-muted-foreground font-medium max-w-[220px] leading-relaxed">
            {t.private_section_desc}
          </p>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 bg-[#4a90e2]/5 border border-[#4a90e2]/10 rounded-full">
          <div className="size-1.5 rounded-full bg-[#6ab344] animate-pulse" />
          <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">
            DealCity
          </span>
        </div>
      </div>
    );
  }

  return (
    <InfiniteScrollContainer
      className="space-y-5"
      onBottomReached={() => hasNextPage && !isFetching && fetchNextPage()}
    >
      {posts.map((post) => (
        <Post key={post.id} post={post} />
      ))}

      {/* ✅ Loader pagination traduit */}
      {isFetchingNextPage && (
        <div className="flex items-center justify-center gap-2 py-5">
          <Loader2 className="size-4 animate-spin text-[#4a90e2]" />
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            {t.loading}
          </span>
        </div>
      )}
    </InfiniteScrollContainer>
  );
}

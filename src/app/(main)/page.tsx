import prisma from "@/lib/prisma";
import { groupVariantFacets } from "@/lib/catalogue-filter";
import { POST_CATEGORIES } from "@/lib/post-categories";
import { validateRequest } from "@/auth";
import TrendsSidebar from "@/components/TrendsSidebar";
import FeedTabs from "@/components/FeedTabs";
import FollowingFeed from "./FollowingFeed";
import ForYouFeed from "./ForYouFeed";
import { CityNeighborhoodFilter } from "@/components/CityNeighborhoodFilter";
import Link from "next/link";
import { Lock } from "lucide-react";
import { Suspense } from "react";

interface PageProps {
  searchParams: Promise<{ city?: string; neighborhood?: string; category?: string; product?: string; variant?: string }>;
}

export default async function Home({ searchParams }: PageProps) {
  const { user } = await validateRequest();
  const resolvedSearchParams = await searchParams;
  const selectedCity = resolvedSearchParams.city;
  const selectedNeighborhood = resolvedSearchParams.neighborhood;
  const { category, product, variant } = resolvedSearchParams;
  // Facets are optional: legacy databases can still display and filter the catalogue.
  const facets = category && POST_CATEGORIES.some(c => c === category) ? await prisma.productAttribute.findMany({
    where: { post: {
      category: { equals: category, mode: "insensitive" },
      ...(selectedCity ? { city: { equals: selectedCity, mode: "insensitive" } } : {}),
      ...(selectedNeighborhood ? { neighborhood: { contains: selectedNeighborhood, mode: "insensitive" } } : {}),
    } },
    select: { name: true, values: true },
    orderBy: { id: "asc" },
    take: 500,
  }).then(groupVariantFacets).catch((error: unknown) => { console.warn("Catalogue facets unavailable", (error as { code?: string })?.code); return []; }) : [];

  const feedKey = JSON.stringify([selectedCity, selectedNeighborhood, category, product, variant]);

  return (
    <main className="flex w-full min-w-0 gap-5 min-h-screen">
      <div className="w-full min-w-0 space-y-4">

        {/* ✅ Filtre Ville & Quartier sécurisé par Suspense */}
        <div className="w-full bg-background/95 backdrop-blur-md border-b border-border/40 px-2 py-2 shadow-xs">
          <div className="max-w-full overflow-x-auto no-scrollbar flex items-center">
            <Suspense fallback={<div className="h-9 w-full animate-pulse bg-gray-100 dark:bg-zinc-800 rounded-xl" />}>
              <CityNeighborhoodFilter facets={facets} />
            </Suspense>
          </div>
        </div>

        <FeedTabs
          key={feedKey}
          userId={user?.id}
          forYouFeed={<ForYouFeed userId={user?.id} city={selectedCity} neighborhood={selectedNeighborhood} category={category} product={product} variant={variant} />}
          followingFeed={
            user ? (
              <FollowingFeed />
            ) : (
              <div className="flex flex-col items-center justify-center py-20 px-6 bg-card rounded-3xl border border-[#4a90e2]/15 text-center space-y-5 shadow-sm max-w-xl mx-auto">
                <div className="relative">
                  <div className="size-16 rounded-2xl bg-[#4a90e2]/10 border border-[#4a90e2]/20 flex items-center justify-center">
                    <Lock className="size-7 text-[#4a90e2]" />
                  </div>
                  <div className="absolute -top-1 -right-1 size-4 rounded-full bg-[#6ab344] border-2 border-card" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-black uppercase italic tracking-tight text-foreground">
                    Section privée
                  </h3>
                  <p className="text-muted-foreground text-xs font-medium max-w-[240px] mx-auto leading-relaxed">
                    Connectez-vous pour voir les publications des vendeurs que vous suivez.
                  </p>
                </div>
                <Link
                  href="/login"
                  className="flex items-center gap-2 bg-[#4a90e2] hover:bg-[#357abd] text-white px-8 py-3 rounded-2xl font-black uppercase italic text-xs tracking-widest shadow-lg shadow-[#4a90e2]/25 hover:scale-105 active:scale-95 transition-all"
                >
                  Se connecter maintenant
                </Link>
                <div className="flex items-center gap-2 px-4 py-1.5 bg-[#4a90e2]/5 border border-[#4a90e2]/10 rounded-full">
                  <div className="size-1.5 rounded-full bg-[#6ab344] animate-pulse" />
                  <span className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">
                    DealCity
                  </span>
                </div>
              </div>
            )
          }
        />
      </div>

      <div className="sticky top-[5.25rem] h-fit hidden xl:block w-80">
        <TrendsSidebar />
      </div>
    </main>
  );
}
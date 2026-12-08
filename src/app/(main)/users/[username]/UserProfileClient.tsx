"use client";

import { useLanguage } from "@/components/LanguageProvider";
import { Store, Heart, ShoppingCart } from "lucide-react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

// ✅ Onglets traduits
// Dans votre fichier UserProfileClient.tsx
export function ProfileTabs({ isUserProfile }: { isUserProfile: boolean }) {
  const { t } = useLanguage();
  return (
    <TabsList className="bg-card border border-border/60 p-1 rounded-2xl flex items-center gap-1 w-full shadow-sm">
      <TabsTrigger
        value="posts"
        className="flex-1 py-2.5 rounded-xl text-muted-foreground text-[11px] font-black uppercase tracking-[0.15em] flex items-center justify-center gap-2 transition-all duration-300 data-[state=active]:bg-primary/5 data-[state=active]:text-primary data-[state=active]:shadow-none"
      >
        <Store className="size-3.5" />
        {t.catalogue}
      </TabsTrigger>
      {isUserProfile && (
        <TabsTrigger
          value="bookmarks"
          className="flex-1 py-2.5 rounded-xl text-muted-foreground text-[11px] font-black uppercase tracking-[0.15em] flex items-center justify-center gap-2 transition-all duration-300 data-[state=active]:bg-rose-500/5 data-[state=active]:text-rose-500 data-[state=active]:shadow-none"
        >
          <Heart className="size-3.5" />
          {t.favorites}
        </TabsTrigger>
      )}
    </TabsList>
  );
}

// ✅ Stats modernisées (Style Twitter/X) avec Commandes
export function ProfileStats({
  postsCount,
  followersNode,
  salesCount,
}: {
  postsCount: number;
  followersNode: React.ReactNode;
  salesCount: number;
}) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-sm select-none">
      {/* Créations */}
      <div className="flex items-center gap-1.5 transition-opacity hover:opacity-80 cursor-pointer">
        <span className="font-bold text-foreground tabular-nums">{postsCount}</span>
        <span className="text-xs text-muted-foreground font-medium lowercase">
          {t.creations}
        </span>
      </div>

      <span className="text-border/70 text-xs hidden sm:inline">·</span>

      {/* Abonnés */}
      <div className="flex items-center gap-1.5 transition-opacity hover:opacity-80 cursor-pointer">
        <span className="font-bold text-foreground tabular-nums">
          {followersNode}
        </span>
        <span className="text-xs text-muted-foreground font-medium lowercase">
          {t.followers}
        </span>
      </div>

      <span className="text-border/70 text-xs hidden sm:inline">·</span>

      {/* ✅ Commandes (Intégration SVG nettoyée) */}
      <div className="flex items-center gap-1.5 transition-opacity hover:opacity-80 cursor-pointer">
        <span className="font-bold text-foreground tabular-nums flex items-center gap-1">
          <ShoppingCart className="size-3.5 text-[#6ab344]" aria-hidden="true" />
          {salesCount}
        </span>
        {/* Ajout de whitespace-nowrap pour éviter que "whatsapp" passe à la ligne tout seul sur petit écran */}
        <span className="text-xs text-muted-foreground font-medium lowercase whitespace-nowrap">
          commandes
        </span>
      </div>
    </div>
  );
}

// ✅ Badge en ligne traduit
export function OnlineBadge() {
  const { t } = useLanguage();
  return (
    <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/40 backdrop-blur-sm border border-white/10 text-white text-[10px] font-bold px-2.5 py-1 rounded-full">
      <span className="size-1.5 rounded-full bg-[#6ab344] animate-pulse" />
      {t.online}
    </div>
  );
}

// ✅ Date membre traduite
export function MemberSince({ dateFormatted }: { dateFormatted: string }) {
  const { t } = useLanguage();
  return (
    <span className="text-muted-foreground flex items-center gap-1 font-medium">
      {t.member_since} {dateFormatted}
    </span>
  );
}

// ✅ Bio par défaut traduite
export function DefaultBio() {
  const { t } = useLanguage();
  return (
    <span className="text-xs text-muted-foreground font-medium leading-relaxed">
      {t.buy_sell_secure}
    </span>
  );
}
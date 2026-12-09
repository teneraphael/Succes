"use client";

import { useSession } from "@/app/(main)/SessionProvider";
import LoadingButton from "@/components/LoadingButton";
import { cn } from "@/lib/utils";
import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useDropzone } from "@uploadthing/react";
import {
  Camera, X,
  Tag, Banknote, Sparkles, Zap,
  Plus, MapPin, Building2, Sliders,
} from "lucide-react";
import { useRef, useState, useEffect, useMemo } from "react";
import { useSubmitPostMutation } from "./mutations";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/use-toast";
import "./styles.css";
import useMediaUpload from "./useMediaUpload";
import AttachmentStudio from "./AttachmentStudio";
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/components/LanguageProvider";
import { generateCombinations, variantKey, variantsFromDrafts, validMinimumOrderQuantity, MAX_ORDER_QUANTITY, type VariantDraft } from "@/lib/product-options";
import VariantEditor from "@/components/commerce/VariantEditor";
import { POST_CATEGORIES } from "@/lib/post-categories";
import { canPublishForSeller } from "@/lib/seller-creator-access";

// ✅ Liste officielle et complète des villes et quartiers du Cameroun
const CITIES_WITH_QUARTERS: Record<string, string[]> = {
  "Douala": [
    "Akwa", "Akwa Nord", "Akwa Sud", "Bonanjo", "Bonapriso", "Bali",
    "Deïdo", "Ndokotti", "New-Bell", "New-Deïdo", "Makepe", "Makepe Missoke",
    "Logbessou", "Logpom", "Kotto", "Bonabéri", "Bonamoussadi", "Bonamoussadi Village",
    "Bassa", "Bassa Industriel", "Ndog-Bong", "Ndog-Passi", "Nkongmondo",
    "PK 8", "PK 10", "PK 11", "PK 12", "PK 13", "PK 14", "PK 17", "PK 19",
    "Nyalla", "Nyalla Village", "Kake", "Sodiko", "Cité des Palmiers",
    "Cité SIC", "Cité Oyack", "Village", "Ndoghem", "Mboppi",
    "Ange Raphael", "Congo", "Bessengue", "Mbanya", "Nkouloulou",
    "Oyack", "Mabanda", "Mboko", "Ndibe", "Ndogbea", "Nkomba",
    "Bepanda", "Bepanda Omnisport", "Bepanda libre", "Ndog-Simple",
    "Cité CICAM", "Cité SONEL", "Ndogsimbi", "Ngodi Bakoko",
    "Ngodi sur Wouri", "Bilongue", "Ndokoti", "Marché Congo",
    "Njo-Njo", "Essengue", "Bonapriso extension", "Bilingue",
    "Maképé Maturité", "Cité SIC Bassa", "Cité Sic Makepe", "Sable", "Yassa", "Ancien Dalip", "Besseke", "Grand Hangar"
  ],
  "Yaoundé": [
    "Centre-ville", "Bastos", "Nlongkak", "Mvan", "Biyem-Assi",
    "Essos", "Mendong", "Ngousso", "Nkolbisson", "Etoudi",
    "Mfandena", "Omnisport", "Messa", "Nkomo", "Nkol-Eton",
    "Kondengui", "Madagascar", "Briqueterie", "Mokolo", "Mvog-Ada",
    "Mvog-Mbi", "Mvog-Beti", "Mvog-Atangana-Mballa", "Obili",
    "Ngoa-Ekelle", "Nkolndongo", "Nkol-Afeme", "Elig-Effa",
    "Elig-Essono", "Elig-Edzoa", "Elig-Mfomo", "Ekounou",
    "Emana", "Ahala", "Soa", "Nkolbison", "Titi",
    "Oyom-Abang", "Olembe", "Nkoldongo", "Etam-Bafia",
    "Odza", "Mimboman", "Cité Verte", "Ntougou", "Nsam",
    "Ngousso Nord", "Ngousso Sud", "Mfou", "Simbock",
    "Nkolafamba", "Tsinga", "Quartier du Lac", "Fébé", "Mbala", "Nkolmesseng",
    "Damas", "Fouda", "Nkomo Village", "Nkoabang", "Nsimeyong", "Obobogo", "Messassi", "Nkomkana"
  ],
  "Bafoussam": [
    "Centre", "Tamdja", "Djeleng", "Kamkop", "Ngouache",
    "Banengo", "Famla", "Tougang", "Plateau", "Lelem",
    "Wenfou", "Koptchou", "Djeleng Nord", "Djeleng Sud",
    "Nylon", "Nattrakom", "Kwa-Kwa", "Nkou'ou", "Bangoua",
    "Fomkap", "Bamendou", "Nkouoptamo", "Tyo-Ville",
    "Kamkop Village", "Kouokoue", "Koupa", "Ngoumou", "Nietche", "Batoufam", "Kouogouo", "Hiala"
  ],
  "Buea": [
    "Molyko", "Great Soppo", "Bonduma", "Mile 16", "Mile 17",
    "Bomaka", "Bokwango", "Buea Town", "Buea Road", "Clerks Quarter",
    "GRA", "Sandpit", "Tole", "Wonyangong", "Muea",
    "Likoko", "Membea", "Lysoka", "Bokova", "Bova",
    "Ewonda", "Muyuka", "Kake", "Sasse", "Wonikang", "Bongo Square", "Small Soppo", "Check Point"
  ],
  "Kribi": [
    "Centre", "Talla", "Mbaa", "Grand Batanga", "Petit Batanga",
    "Mpalla", "Lolabé", "Londji", "Nziou", "Bibamba",
    "Mpolongwe", "Quartier Belle Vue", "Quartier Commerce",
    "Camping", "Nouvelle Route", "Akom II", "Mboa Manga", "Mpang", "Ngoye", "Ocean", "Mbadji", "Dombe", "Bousouma", "Mbeka'a"
  ],
  "Limbe": [
    "Down Beach", "Mile 4", "Clerks Quarter", "Bota",
    "New Town", "Cassava Farm", "GRA", "Church Street",
    "Mabeta", "Motowo", "Half Mile", "Congo Town",
    "Mbende", "Sanje", "Idenau", "Mokundange", "Middle Farm", "Unity Quarters"
  ],
  "Garoua": [
    "Centre", "Lopéré", "Plateau", "Marouaré", "Poumpoumré",
    "Souaré", "Djamboutou", "Bagaladji", "Bocklé",
    "Roumdé Adjia", "Foulbéré", "Dougoy", "Ngong",
    "Bibémi", "Mayo Hourna", "Yelwa", "Caldou", "Djarengol", "Base", "Ouro-Laddeo"
  ],
  "Maroua": [
    "Centre", "Dougoy", "Palar", "Kakataré", "Louggéré",
    "Domayo", "Zokok", "Dougoï", "Bonguel", "Roudouré",
    "Hardé", "Founangué", "Makabaye", "Kodek", "Papata",
    "Pitoa", "Balaza", "Dogba", "Pitoare", "Foumban Road", "Hardjo", "Abattoir", "Drogue", "Doualaré"
  ],
  "Ngaoundéré": [
    "Centre", "Dang", "Mbideng", "Gadamabanga", "Baladji",
    "Jareng", "Boulkitou", "Madiré", "Ngaoundaba", "Martap",
    "Tibati", "Dibi", "Béka", "Sabongari", "Ribeirao"
  ],
  "Bamenda": [
    "Commercial Avenue", "Up Station", "Old Town", "Nkwen",
    "Ntarikon", "Cowbell", "Hospital Area", "Food Market",
    "Mbatu", "Mulang", "Barrack", "Mile 4 Nkwen",
    "Mankon", "Azire", "Pinyin", "Bambui", "Bambili",
    "Bali", "Santa", "Bafut", "Mile 3", "Mile 2", "New Town", "Nitop", "Abangoh"
  ],
  "Bertoua": [
    "Centre", "Nkolbikon", "Haoussa", "Mboukou", "Mokolo",
    "Cité des Sapeurs", "Cité Meiganga", "Mindourou",
    "Doumé", "Abong-Mbang", "Lomié", "Enia", "Bongandé", "Kpokolota"
  ],
  "Ebolowa": [
    "Centre", "Angalé", "Nkoltang", "Nkol-Nnam", "Mengong",
    "Mvangan", "Ambam", "Ma'an", "Meyo-Centre", "Efoulan", "Nko'ovos", "Akak", "Meimbang", "Ebolowa II"
  ],
  "Edéa": [
    "Centre", "Port", "Cité ALUCAM", "Pont-Rail", "Borne 5",
    "Ndog-Bong", "Malimba", "Mouanko", "Dizangué"
  ],
  "Kumba": [
    "Mile 1", "Mile 2", "Mile 3", "Mile 4", "Mile 6",
    "Buea Road", "Fiango", "Mbeng", "Kake",
    "Tiko Road", "Komb", "Mundemba"
  ],
  "Nkongsamba": [
    "Centre", "Bamendjou", "Melong", "Manjo", "Loum",
    "Mbanga", "Njoré", "Bakaka", "Tombel"
  ],
  "Sangmélima": [
    "Centre", "Biba", "Djoum", "Oveng", "Bengbis",
    "Meyomessala", "Zoétélé"
  ],
  "Foumban": [
    "Centre", "Njimom", "Koutaba", "Magba", "Malantouen",
    "Bangourain", "Mvoutte", "Njinka", "Mpepouo", "Aéroport", "Palais"
  ],
  "Dschang": [
    "Centre", "Foto", "Fongo-Tongo", "Santchou", "Kékem",
    "Bafou", "Penka-Michel"
  ],
  "Mbouda": [
    "Centre", "Batcham", "Babadjou", "Bafang", "Bandja",
    "Galim", "Batié"
  ],
  "Tibati": [
    "Centre", "Ngaoundal", "Mbakaou", "Wouldé"
  ],
  "Batouri": [
    "Centre", "Kentzou", "Ndélélé", "Yokadouma",
    "Moloundou", "Nola"
  ],
};

export default function PostEditor() {
  const { user } = useSession();
  const { t, lang } = useLanguage();
  const mutation = useSubmitPostMutation();
  const router = useRouter();
  const { toast } = useToast();

  const [productName, setProductName] = useState("");
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [priceType, setPriceType] = useState("Prix taxer / Discutable");
  const [stock, setStock] = useState("1");
  const [minimumQuantity, setMinimumQuantity] = useState("1");
  const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([]);
  const variantResult = useMemo(() => {
    try { return variantsFromDrafts(variantDrafts); } catch { return null; }
  }, [variantDrafts]);
  const variants = variantResult?.variants ?? [];
  const attributes = variantResult?.attributes ?? [];
  const totalVariantStock = variants.reduce((sum, variant) => sum + variant.stock, 0);
  const validVariants = variantResult !== null;
  const [city, setCity] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [targetUserId, setTargetUserId] = useState("me");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [draftReady, setDraftReady] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [pioneers, setPioneers] = useState<{ id: string; displayName: string; username: string }[]>([]);

  const isAdmin = canPublishForSeller(user);

  const availableNeighborhoods = CITIES_WITH_QUARTERS[city as keyof typeof CITIES_WITH_QUARTERS] || [];

  useEffect(() => {
    if (isAdmin) {
      fetch("/api/admin/pioneers")
        .then((r) => r.json())
        .then((data) => setPioneers(Array.isArray(data) ? data : (data.pioneers || [])))
        .catch(console.error);
    }
  }, [isAdmin]);

  const { startUpload, attachments, isUploading, uploadProgress, removeAttachment, reset: resetMediaUploads } = useMediaUpload();
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: startUpload,
    disabled: isUploading,
  } as any);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ bold: false, italic: false }),
      Placeholder.configure({ placeholder: t.description_placeholder }),
    ],
    immediatelyRender: false,
    onUpdate: ({ editor }) => setDescriptionDraft(editor.getText({ blockSeparator: "\n" })),
    editorProps: {
      handlePaste(view, event) {
        const text = event.clipboardData?.getData("text/plain");
        if (!text || !text.includes("\n")) return false;
        event.preventDefault();
        const lines = text.split("\n");
        const { state, dispatch } = view;
        const { schema, tr } = state;
        let transaction = tr.deleteSelection();
        let pos = transaction.selection.from;
        lines.forEach((line, index) => {
          if (index > 0) {
            const node = schema.nodes.paragraph.createAndFill();
            if (node) { transaction = transaction.insert(pos, node); pos += node.nodeSize; }
          }
          if (line.trim().length > 0) {
            const textNode = schema.text(line);
            transaction = transaction.insert(pos, textNode);
            pos += textNode.nodeSize;
          }
        });
        dispatch(transaction.scrollIntoView());
        return true;
      },
    },
  });

  const draftKey = `dealcity:post-draft:${user?.id ?? "anonymous"}`;
  useEffect(() => {
    if (!editor || draftReady || !user) return;
    try {
      const saved = sessionStorage.getItem(draftKey);
      if (saved) {
        const draft = JSON.parse(saved);
        setProductName(draft.productName || "");
        setCategory(draft.category || "");
        setPrice(draft.price || "");
        setPriceType(draft.priceType || "Prix taxer / Discutable");
        if (Array.isArray(draft.variantDrafts)) {
          setVariantDrafts(draft.variantDrafts);
        } else if (Array.isArray(draft.attributeRows) && draft.attributeRows.length) {
          try {
            const options = draft.attributeRows.map((row: {name: string; values: string}) => ({
              name: row.name.trim(), values: row.values.split(",").map(v => v.trim()).filter(Boolean),
            }));
            const old = generateCombinations(options);
            setVariantDrafts(old.map(combination => {
              const details = draft.variantDetails?.[variantKey(combination)];
              return {options:Object.entries(combination).map(([name,value])=>({name,value})),price:String(details?.price ?? draft.price ?? ""),stock:String(details?.stock ?? "")};
            }));
          } catch {}
        }
        setStock(draft.stock || "1");
        setMinimumQuantity(String(draft.minimumQuantity ?? "1"));
        setCity(draft.city || "");
        setNeighborhood(draft.neighborhood || "");
        setTargetUserId(draft.targetUserId || "me");
        if (draft.description) editor.commands.setContent(draft.description);
        setDraftRestored(true);
      }
    } catch {}
    setDraftReady(true);
  }, [editor, draftKey, draftReady, user]);

  useEffect(() => {
    if (!draftReady) return;
    const save = () => {
      try {
        sessionStorage.setItem(draftKey, JSON.stringify({
          productName, category, price, priceType, variantDrafts, stock, minimumQuantity, city, neighborhood,
          targetUserId, description: descriptionDraft,
        }));
      } catch {}
    };
    save();
  }, [draftReady, draftKey, productName, category, price, priceType, variantDrafts, stock, minimumQuantity, city, neighborhood, targetUserId, descriptionDraft]);

  const description = editor?.getText({ blockSeparator: "\n" }) || "";

  const isFormValid =
    productName.trim() !== "" &&
    category !== "" &&
    (variantDrafts.length > 0 || (Number.isInteger(Number(price)) && Number(price) > 0)) &&
    priceType.trim() !== "" &&
    (variantDrafts.length > 0 ? validVariants : stock.trim() !== "" && Number.isInteger(Number(stock)) && Number(stock) >= 0) &&
    minimumQuantity.trim() !== "" && validMinimumOrderQuantity(Number(minimumQuantity)) &&
    city.trim() !== "" &&
    neighborhood.trim() !== "" &&
    attachments.every(a => !!a.mediaId && !a.isUploading);

  function onSubmit() {
    if (!isFormValid) return;

    const formattedCity = city.trim();
    const formattedNeighborhood = neighborhood.trim();

    const finalStock = variants.length ? totalVariantStock : Number(stock);
    const finalPrice = variants.length ? Math.min(...variants.map(v => v.price)) : Number(price);
    const stockInfo = `\n QUANTITÉ GLOBALE : ${finalStock}`;
    const locationInfo = `\n LOCALISATION : ${formattedNeighborhood}, ${formattedCity}`;

    mutation.mutate(
      {
        content: ` PRODUIT : ${productName}\n PRIX : ${finalPrice} FCFA (${priceType})${stockInfo}${locationInfo}\n\n DESCRIPTION :\n${description}`,
        category,
        mediaIds: attachments.map((a: any) => a.mediaId).filter(Boolean) as string[],
        stock: finalStock,
        minimumQuantity: Number(minimumQuantity),
        city: formattedCity,
        neighborhood: formattedNeighborhood,
        targetUserId: isAdmin && targetUserId !== "me" ? targetUserId : undefined,
        attributes,
        variants,
      },
      {
        onSuccess: () => {
          try { sessionStorage.removeItem(draftKey); } catch {}
          setDraftRestored(false);
          editor?.commands.clearContent();
          setProductName("");
          setCategory("");
          setPrice("");
          setPriceType("Prix taxer / Discutable");
          setVariantDrafts([]);
          setStock("1");
          setMinimumQuantity("1");
          setCity("");
          setNeighborhood("");
          setTargetUserId("me");
          resetMediaUploads();
          toast({ description: t.product_published });
          router.refresh();
        },
      },
    );
  }

  if (!user) return null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between pb-4 border-b border-border/40">
        <div className="flex items-center gap-3">
          <div className="size-8 rounded-xl bg-[#4a90e2]/10 border border-[#4a90e2]/20 flex items-center justify-center">
            <Zap className="size-4 text-[#4a90e2]" />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
              {t.seller_studio}
            </p>
            <p className="text-[9px] text-muted-foreground/60 font-medium">DealCity</p>
          </div>
        </div>

        {isAdmin && (
          <Select value={targetUserId} onValueChange={setTargetUserId}>
            <SelectTrigger className="h-9 w-[180px] rounded-2xl bg-muted border-none text-[10px] font-black uppercase outline-none focus:ring-0 italic">
              <SelectValue placeholder="Substitution" />
            </SelectTrigger>
            <SelectContent className="rounded-2xl">
              <SelectItem value="me" className="text-xs font-bold uppercase italic">
                ✨ Mon Profil
              </SelectItem>
              {pioneers.map((p) => (
                <SelectItem key={p.id} value={p.id} className="text-xs font-bold uppercase italic">
                  👤 {p.username}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {draftRestored && (
          <p className="col-span-full rounded-xl bg-[#4a90e2]/10 px-3 py-2 text-xs text-foreground" role="status">
            Brouillon récupéré. Vérifiez les informations et ajoutez à nouveau vos photos ou vidéos si nécessaire.
          </p>
        )}
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="h-12 rounded-2xl border border-[#4a90e2]/10 px-4 text-xs font-black uppercase">
            <SelectValue placeholder="Catégorie du produit" />
          </SelectTrigger>
          <SelectContent>
            {POST_CATEGORIES.map((value) => (
              <SelectItem key={value} value={value}>{value}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative md:col-span-1">
          <Tag className="absolute left-4 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <input
            placeholder={t.product_name}
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
            className="w-full h-12 pl-12 rounded-2xl bg-[#f8faff] dark:bg-zinc-800/50 border border-[#4a90e2]/10 focus:border-[#4a90e2]/30 focus:ring-2 focus:ring-[#4a90e2]/8 outline-none transition-all text-sm font-black uppercase tracking-tight"
          />
        </div>

        <div className="relative">
          <Banknote className="absolute left-4 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <input
            placeholder={t.price}
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full h-12 pl-12 rounded-2xl bg-[#f8fff8] dark:bg-zinc-800/50 border border-[#6ab344]/10 focus:border-[#6ab344]/30 focus:ring-2 focus:ring-[#6ab344]/8 outline-none transition-all text-sm font-black text-[#6ab344]"
          />
        </div>

        {/* ✅ Nouveau Sélecteur pour le type de prix */}
        <div className="relative">
          <Select value={priceType} onValueChange={setPriceType}>
            <SelectTrigger className="w-full h-12 rounded-2xl bg-[#f8faff] dark:bg-zinc-800/50 border border-[#4a90e2]/10 px-4 text-xs font-black uppercase">
              <div className="flex items-center gap-2 truncate">
                <Sliders className="size-4 text-muted-foreground shrink-0" />
                <SelectValue placeholder="Type de prix" />
              </div>
            </SelectTrigger>
            <SelectContent className="rounded-2xl">
              <SelectItem value="Prix taxer / Discutable" className="text-xs font-black uppercase">
                Prix taxer / Discutable
              </SelectItem>
              <SelectItem value="Légèrement discutable" className="text-xs font-black uppercase">
                Légèrement discutable
              </SelectItem>
              <SelectItem value="Prix fixe / Non discutable" className="text-xs font-black uppercase">
                Prix fixe / Non discutable
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Select value={city} onValueChange={(value) => { setCity(value); setNeighborhood(""); }}>
          <SelectTrigger className="w-full h-12 rounded-2xl bg-[#f8faff] dark:bg-zinc-800/50 border border-[#4a90e2]/10 px-4 text-sm font-black uppercase">
            <div className="flex items-center gap-2 truncate">
              <Building2 className="size-4 text-muted-foreground shrink-0" />
              <SelectValue placeholder=" ville" />
            </div>
          </SelectTrigger>
          <SelectContent className="rounded-2xl max-h-60">
            {Object.keys(CITIES_WITH_QUARTERS).map((c: string) => (
              <SelectItem key={c} value={c} className="text-xs font-black uppercase">
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={neighborhood} onValueChange={setNeighborhood} disabled={!city}>
          <SelectTrigger className="w-full h-12 rounded-2xl bg-[#f8faff] dark:bg-zinc-800/50 border border-[#4a90e2]/10 px-4 text-sm font-black uppercase disabled:opacity-50">
            <div className="flex items-center gap-2 truncate">
              <MapPin className="size-4 text-muted-foreground shrink-0" />
              <SelectValue placeholder=" quartier" />
            </div>
          </SelectTrigger>
          <SelectContent className="rounded-2xl max-h-60">
            {availableNeighborhoods.map((n: string) => (
              <SelectItem key={n} value={n} className="text-xs font-black uppercase">
                {n}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="relative">
          <input
            placeholder={t.stock}
            type="number"
            min="0"
            value={variantDrafts.length ? totalVariantStock : stock}
            disabled={variantDrafts.length > 0}
            onChange={(e) => setStock(e.target.value)}
            className="w-full h-12 px-4 rounded-2xl bg-[#f8faff] dark:bg-zinc-800/50 border border-[#4a90e2]/10 focus:border-[#4a90e2]/30 outline-none transition-all text-sm font-black text-center"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[9px] font-black uppercase tracking-widest text-muted-foreground pointer-events-none">
            {t.stock}
          </span>
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-bold">{lang === "en" ? "Minimum order quantity" : "Quantité minimale à commander"}</span>
        <input type="number" min={1} max={MAX_ORDER_QUANTITY} step={1} required
          value={minimumQuantity} onChange={e => setMinimumQuantity(e.target.value)}
          className="w-full h-12 px-4 rounded-2xl bg-[#f8faff] dark:bg-zinc-800/50 border border-[#4a90e2]/10 text-sm font-bold" />
        <span className="block text-xs text-muted-foreground">{lang === "en" ? "Minimum pieces per selected variant (1 for retail)." : "Nombre minimum de pièces par variante sélectionnée (1 pour la vente à l’unité)."}</span>
        {!validMinimumOrderQuantity(Number(minimumQuantity)) && <span className="block text-xs text-red-600">{lang === "en" ? "Enter a whole number from 1 to 100,000." : "Saisissez un entier entre 1 et 100 000."}</span>}
      </label>

      <VariantEditor drafts={variantDrafts} onChange={setVariantDrafts} basePrice={price} />
      {variantDrafts.length > 0 && (!validVariants
        ? <p className="text-xs text-red-600">Renseignez les options, le prix et le stock de chaque variante, sans doublons.</p>
        : <p className="text-xs text-muted-foreground">Stock total : {totalVariantStock}</p>)}

      <div
        {...getRootProps()}
        className={cn(
          "relative rounded-2xl bg-[#f8faff] dark:bg-zinc-800/50 border border-[#4a90e2]/10 transition-all",
          isDragActive && "border-[#4a90e2]/40 bg-[#4a90e2]/5",
        )}
      >
        <EditorContent
          editor={editor}
          className="min-h-[120px] w-full px-4 py-3 prose dark:prose-invert max-w-none text-sm focus:outline-none"
        />
        <input {...getInputProps()} />
      </div>

      {!!attachments.length && (
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4">
          {attachments.map((attachment) => (
            <AttachmentStudio
              key={attachment.customId}
              attachment={attachment}
              onRemove={() => removeAttachment(attachment.customId)}
            />
          ))}
        </div>
      )}

      {isUploading && (
        <div className="space-y-2 rounded-2xl border border-[#4a90e2]/20 bg-[#4a90e2]/5 p-4" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-xs font-bold text-foreground">
            <span>{uploadProgress === 100 ? "Traitement des médias…" : "Téléversement des médias…"}</span>
            <span>{Math.round(uploadProgress ?? 0)} %</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#4a90e2]/15" role="progressbar" aria-label="Téléversement des médias" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(uploadProgress ?? 0)}>
            <div className="h-full rounded-full bg-[#4a90e2] transition-[width] duration-300" style={{ width: `${Math.round(uploadProgress ?? 0)}%` }} />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between pt-4 border-t border-border/40">
        <AddAttachmentsButton
          onFilesSelected={startUpload}
          disabled={isUploading || attachments.length >= 10}
          label={t.add_media}
        />

        <LoadingButton
          onClick={onSubmit}
          loading={mutation.isPending}
          disabled={!isFormValid || isUploading}
          className="rounded-2xl px-6 font-black text-xs uppercase italic tracking-widest bg-[#6ab344] hover:bg-[#5a9a38] text-white shadow-lg shadow-[#6ab344]/20 transition-all h-11 active:scale-[0.97]"
        >
          <Sparkles className="size-3.5 mr-1.5" />
          {t.publish_product}
        </LoadingButton>
      </div>
    </div>
  );
}

function AddAttachmentsButton({ onFilesSelected, disabled, label }: any) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => fileInputRef.current?.click()}
        className="flex items-center gap-2 px-3 py-2 rounded-xl text-muted-foreground hover:text-[#4a90e2] hover:bg-[#4a90e2]/8 border border-transparent hover:border-[#4a90e2]/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
      >
        <Camera className="size-5" />
        <span className="text-[10px] font-black uppercase tracking-widest hidden sm:block">
          {label}
        </span>
      </button>
      <input
        type="file" accept="image/*,video/*" multiple
        ref={fileInputRef} className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length) onFilesSelected(files);
          e.target.value = "";
        }}
      />
    </>
  );
}

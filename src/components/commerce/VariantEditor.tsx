"use client";

import { Plus, X } from "lucide-react";
import { type VariantDraft, validVariantOptionName } from "@/lib/product-options";

const optionTypes = ["Couleur", "Taille", "Pointure", "Modèle", "Capacité", "Matière", "Format", "Poids", "Parfum", "Autre"];
const field = "w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
export default function VariantEditor({ drafts, onChange, basePrice = "" }: {
  drafts: VariantDraft[];
  onChange: (drafts: VariantDraft[]) => void;
  basePrice?: string;
}) {
  const patch = (index: number, row: VariantDraft) => onChange(drafts.map((d, i) => i === index ? row : d));
  return (
    <section className="space-y-3 rounded-2xl border border-border p-3">
      <div className="space-y-1">
        <h2 className="font-bold">Variantes du produit</h2>
        <p className="text-xs text-muted-foreground">Une carte = un article précis. Exemple : Noir, taille XL, 5 500 FCFA, stock 10. Ajoutez une autre carte pour XXL noir ou XL rouge. Ne remplissez que les options utiles.</p>
      </div>
      {drafts.map((draft, index) => (
        <div key={index} className="space-y-3 rounded-xl border-2 border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Variante {index + 1}</h3>
            <button type="button" aria-label={`Supprimer variante ${index + 1}`} onClick={() => onChange(drafts.filter((_, i) => i !== index))} className="p-2 text-red-600"><X className="size-4" /></button>
          </div>
          {draft.options.map((option, j) => (
            <div key={j} className="space-y-1">
              <div className="flex items-center gap-2">
                <select aria-label={`Type d'option ${j + 1} de la variante ${index + 1}`} className={field} value={optionTypes.includes(option.name) ? option.name : "Autre"} onChange={e => patch(index, {...draft, options:draft.options.map((o,k)=>k===j?{...o,name:e.target.value==="Autre"?"":e.target.value}:o)})}>
                  {optionTypes.map(type => <option key={type} value={type}>{type}</option>)}
                </select>
                <button type="button" aria-label="Retirer cette option" className="p-2" onClick={() => patch(index, {...draft, options:draft.options.filter((_,k)=>k!==j)})}><X className="size-4" /></button>
              </div>
              {!optionTypes.includes(option.name) && <input className={field} aria-label="Nom de l'option personnalisée" placeholder="Ex. Matière" value={option.name} onChange={e=>patch(index,{...draft,options:draft.options.map((o,k)=>k===j?{...o,name:e.target.value}:o)})}/>}
              <input className={field} aria-label={`Valeur ${option.name || "personnalisée"} de variante ${index+1}`} placeholder={option.name === "Couleur" ? "Ex. Noir" : option.name === "Taille" ? "Ex. XL" : option.name === "Pointure" ? "Ex. 42" : "Valeur de l'option"} value={option.value} onChange={e=>patch(index,{...draft,options:draft.options.map((o,k)=>k===j?{...o,value:e.target.value}:o)})}/>
              {!!option.value && !validVariantOptionName(option.name) && <p className="text-xs text-red-600">Choisissez un type d’option (Taille, Couleur…), pas une taille ou une pointure comme nom.</p>}
            </div>
          ))}
          <button type="button" disabled={draft.options.length>=5} className="text-xs font-semibold text-[#4a90e2] disabled:opacity-50" onClick={()=>patch(index,{...draft,options:[...draft.options,{name:"",value:""}]})}>+ Ajouter une caractéristique</button>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs font-semibold">Prix (FCFA)<input type="number" min="1" step="1" className={field} value={draft.price} onChange={e=>patch(index,{...draft,price:e.target.value})}/></label>
            <label className="space-y-1 text-xs font-semibold">Stock<input type="number" min="0" step="1" className={field} value={draft.stock} onChange={e=>patch(index,{...draft,stock:e.target.value})}/></label>
          </div>
        </div>
      ))}
      <button type="button" disabled={drafts.length >= 100} onClick={()=>onChange([...drafts,{options:[{name:"Couleur",value:""},{name:"Taille",value:""}],price:basePrice,stock:""}])} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#4a90e2] p-3 text-sm font-bold text-[#4a90e2] disabled:opacity-50"><Plus className="size-4"/> Ajouter une variante</button>
    </section>
  );
}

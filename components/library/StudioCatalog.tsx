"use client";

import { useMemo, useState } from "react";
import { CONSTRUCTION_CATALOG } from "@/data/constructions/catalog";
import { MATERIAL_CATALOG } from "@/data/materials/catalog";
import { OBJECT_CATALOG } from "@/data/objects/catalog";
import { filterObjects, matchesSearch, OBJECT_SCOPES } from "@/data/objects/search";
import type { ObjectScope } from "@/data/objects/catalog";
import { PLANT_CATALOG } from "@/data/plants/catalog";
import type { CatalogSelection } from "@/core/cad/catalogPlacement";

const tabs = [["object", "Objekte"], ["construction", "Bauweisen"], ["plant", "Pflanzen"], ["material", "Materialien"]] as const;
export function StudioCatalog({ onChoose }: { onChoose: (item: CatalogSelection) => void }) {
  const [tab, setTab] = useState<CatalogSelection["kind"]>("object");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"Alle" | ObjectScope>("Gebäude & Architektur");
  const [category, setCategory] = useState("Alle");
  const entries = useMemo(() => {
    if (tab === "object") return filterObjects(scope, "Alle", query, "name").map(d => ({
      id: d.id, name: d.name, category: d.category, search: d.keywords.join(" "), icon: d.icon
    }));
    if (tab === "construction") return CONSTRUCTION_CATALOG.map(d => ({
      id: d.id, name: d.name, category: d.category, search: [d.classification, ...d.keywords].join(" "), icon: d.icon
    }));
    if (tab === "plant") return PLANT_CATALOG.map(d => ({
      id: d.id, name: d.commonName, category: ({ tree: "Bäume", shrub: "Sträucher", hedge: "Hecken", perennial: "Stauden", grass: "Gräser" })[d.category],
      search: d.botanicalName, icon: "✦"
    }));
    return MATERIAL_CATALOG.map(d => ({ id: d.id, name: d.name, category: d.category, search: d.specification ?? "", icon: "◈" }));
  }, [tab, scope, query]);
  const categories = [...new Set(entries.map(d => d.category))].sort((a, b) => a.localeCompare(b, "de"));
  const filtered = entries.filter(d => (category === "Alle" || d.category === category) &&
    (tab === "object" || matchesSearch(query, [d.name, d.category, d.search].join(" "))));
  return <section className="studioCatalog" aria-label="Objektdatenbank im Studio">
    <div className="catalogTabs" role="group" aria-label="Katalogbereiche">
      {tabs.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id}
        onClick={() => { setTab(id); setCategory("Alle"); setQuery(""); }}>{label}</button>)}
    </div>
    <div className="catalogFilters">
      <label>Suchen<input type="search" placeholder="z. B. Fenster, Dach, Beton" value={query} onChange={e => { setQuery(e.target.value); setCategory("Alle"); }} /></label>
      {tab === "object" && <label>Bereich<select value={scope} onChange={e => { setScope(e.target.value as typeof scope); setCategory("Alle"); }}>
        {["Alle", ...OBJECT_SCOPES].map(s => <option key={s}>{s}</option>)}
      </select></label>}
      <label>Kategorie<select value={category} onChange={e => setCategory(e.target.value)}>
        {["Alle", ...categories].map(c => <option key={c}>{c}</option>)}
      </select></label>
    </div>
    <p className="catalogHint">{filtered.length} Treffer · {tab === "material" ? "Material wählen, dann Objekt anklicken." : "Eintrag wählen, danach im Plan beliebig oft platzieren."}</p>
    <div className="catalogResults">
      {filtered.map(d => <button key={d.id} type="button" onClick={() => onChoose({ kind: tab, id: d.id, name: d.name })}>
        <span aria-hidden="true">{d.icon}</span><span><strong>{d.name}</strong><small>{d.category}</small></span><b aria-hidden="true">＋</b>
      </button>)}
      {!filtered.length && <p>Keine Treffer. Suche oder Filter ändern.</p>}
    </div>
  </section>;
}

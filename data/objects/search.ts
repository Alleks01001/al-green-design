import { OBJECT_CATALOG, type ObjectCategory, type ObjectDefinition, type ObjectScope } from "./catalog";

export const OBJECT_SCOPES: ObjectScope[] = ["Außenraum", "Innenraum", "Gebäude & Architektur"];
export type ObjectSort = "catalog" | "name" | "category";

export function objectScopes(item: ObjectDefinition): ObjectScope[] {
  if (item.scope) return [item.scope];
  if (item.hostRequired || item.category === "Öffnungen") return ["Gebäude & Architektur", "Innenraum"];
  if (item.category === "Architektur" || item.kind === "building" || item.kind === "wall") return ["Außenraum", "Gebäude & Architektur"];
  return ["Außenraum"];
}

function normalize(value: string, transliterate = true) {
  const lower=value.toLocaleLowerCase("de").replace(/ß/g,"ss");
  return (transliterate ? lower.replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue") : lower).normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
}

export function matchesSearch(query: string, text: string) {
  const haystack = normalize(text), plain=normalize(text,false);
  return normalize(query).split(/\s+/).every(token => haystack.includes(token)) ||
    normalize(query,false).split(/\s+/).every(token => plain.includes(token));
}

export function filterObjects(scope: "Alle" | ObjectScope, category: "Alle" | ObjectCategory, query: string, sort: ObjectSort) {
  const results = OBJECT_CATALOG.filter(item =>
    (scope === "Alle" || objectScopes(item).includes(scope)) &&
    (category === "Alle" || category === item.category) &&
    matchesSearch(query, [item.name, item.category, item.classification, item.id, ...objectScopes(item), ...item.keywords].join(" "))
  );
  if (sort === "name") results.sort((a,b) => a.name.localeCompare(b.name,"de"));
  if (sort === "category") results.sort((a,b) => a.category.localeCompare(b.category,"de") || a.name.localeCompare(b.name,"de"));
  return results;
}

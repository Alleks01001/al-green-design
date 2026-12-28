import type { ObjectDefinition } from "./catalog";

type Size = [number, number, number];
type Entry = [string, string, string, ObjectDefinition["category"], Size, string, string[]];

const interior: Entry[] = [
  ["dining-chair", "Esszimmerstuhl", "chair", "Sitzmöbel", [.48,.52,.86], "mat-thermowood", ["essen", "stuhl"]],
  ["dining-table", "Esstisch Eiche", "table", "Sitzmöbel", [1.8,.9,.76], "mat-thermowood", ["essen", "tisch", "eiche"]],
  ["round-table", "Runder Esstisch", "round-table", "Sitzmöbel", [1.2,1.2,.75], "mat-thermowood", ["essen", "rund"]],
  ["coffee-table", "Couchtisch", "table", "Wohnen", [1.1,.6,.42], "mat-thermowood", ["wohnzimmer", "tisch"]],
  ["living-sofa", "Wohnzimmersofa 3-Sitzer", "sofa", "Wohnen", [2.4,.95,.85], "mat-fabric", ["couch", "wohnen"]],
  ["armchair", "Polstersessel", "lounge-chair", "Wohnen", [.85,.85,.85], "mat-fabric", ["sessel", "wohnen"]],
  ["double-bed", "Doppelbett 180 × 200", "bed", "Schlafen", [1.9,2.1,1.05], "mat-thermowood", ["schlafzimmer", "bett"]],
  ["single-bed", "Einzelbett", "bed", "Schlafen", [1,2.1,.9], "mat-thermowood", ["schlafzimmer", "bett"]],
  ["nightstand", "Nachttisch", "cabinet", "Schlafen", [.5,.4,.5], "mat-thermowood", ["schlafzimmer", "schrank"]],
  ["wardrobe", "Kleiderschrank", "cabinet", "Schlafen", [2.1,.62,2.3], "mat-thermowood", ["schlafzimmer", "schrank"]],
  ["bookshelf", "Bücherregal", "shelf", "Wohnen", [1.2,.35,1.9], "mat-thermowood", ["regal", "bücher"]],
  ["sideboard", "Sideboard", "cabinet", "Wohnen", [1.8,.45,.8], "mat-thermowood", ["schrank", "kommode"]],
  ["desk", "Schreibtisch", "table", "Büro", [1.5,.75,.75], "mat-thermowood", ["büro", "arbeit", "tisch"]],
  ["office-chair", "Bürostuhl", "chair", "Büro", [.65,.65,1.1], "mat-fabric", ["büro", "stuhl"]],
  ["kitchen-base", "Küchenunterschrank", "cabinet", "Küche", [.6,.6,.92], "mat-thermowood", ["küche", "arbeitsplatte"]],
  ["kitchen-island", "Kücheninsel", "kitchen-island", "Küche", [2,.95,.94], "mat-thermowood", ["küche", "insel", "arbeitsplatte"]],
  ["fridge", "Kühlschrank", "cabinet", "Küche", [.65,.7,1.85], "mat-anthracite-metal", ["küche", "gerät"]],
  ["sink", "Spülenschrank", "vanity", "Küche", [.9,.65,.92], "mat-thermowood", ["spüle", "wasser", "küche"]],
  ["vanity", "Waschtisch mit Unterschrank", "vanity", "Bad", [.95,.55,.88], "mat-thermowood", ["bad", "waschbecken"]],
  ["bath", "Badewanne", "bath", "Bad", [1.75,.8,.58], "mat-porcelain", ["bad", "wanne", "sanitär"]],
  ["shower", "Duschkabine", "shower", "Bad", [.95,.95,2.1], "mat-glass", ["bad", "dusche", "glas"]],
  ["wc", "WC", "toilet", "Bad", [.4,.7,.8], "mat-porcelain", ["bad", "toilette", "sanitär"]],
  ["rug", "Teppich", "rug", "Wohnen", [2.4,1.6,.02], "mat-fabric", ["boden", "wohnzimmer"]],
  ["floor-lamp", "Stehleuchte", "floor-lamp", "Beleuchtung", [.45,.45,1.65], "mat-anthracite-metal", ["licht", "lampe", "wohnen"]],
];

const architecture: Entry[] = [
  ["house-gable", "Einfamilienhaus mit Satteldach", "gable-house", "Gebäude", [10,8,7.2], "mat-concrete", ["haus", "wohnen", "satteldach"]],
  ["house-flat", "Modernes Flachdachhaus", "flat-house", "Gebäude", [12,8,3.3], "mat-concrete", ["haus", "flachdach", "bungalow"]],
  ["garage", "Einzelgarage", "garage", "Gebäude", [3.6,6,2.7], "mat-concrete", ["auto", "garage"]],
  ["garden-shed", "Gerätehaus mit Satteldach", "gable-house", "Gebäude", [3,2.4,2.5], "mat-thermowood", ["garten", "schuppen"]],
  ["concrete-column", "Stahlbetonstütze", "column", "Tragwerk", [.3,.3,2.8], "mat-concrete", ["stütze", "säule", "statik"]],
  ["timber-column", "Holzstütze", "column", "Tragwerk", [.16,.16,2.6], "mat-larch", ["stütze", "holz", "statik"]],
  ["steel-column", "Stahlstütze (H-Profil, schematisch)", "steel-column", "Tragwerk", [.2,.2,3], "mat-anthracite-metal", ["stütze", "stahl", "profil", "statik"]],
  ["timber-beam", "Holzträger rechteckig", "beam", "Tragwerk", [4,.16,.28], "mat-larch", ["balken", "träger", "statik"]],
  ["concrete-beam", "Stahlbetonunterzug", "beam", "Tragwerk", [5,.3,.5], "mat-concrete", ["träger", "unterzug", "statik"]],
  ["steel-beam", "Stahlträger I-Profil (schematisch)", "steel-beam", "Tragwerk", [4,.18,.3], "mat-anthracite-metal", ["träger", "stahl", "profil", "statik"]],
  ["floor-slab", "Geschossdecke rechteckig", "slab", "Tragwerk", [5,4,.22], "mat-concrete", ["decke", "platte", "statik"]],
  ["foundation", "Einzelfundament", "foundation", "Tragwerk", [1.2,1.2,.5], "mat-concrete", ["fundament", "gründung", "statik"]],
  ["strip-foundation", "Streifenfundament", "foundation", "Tragwerk", [4,.6,.5], "mat-concrete", ["fundament", "gründung", "statik"]],
  ["wall-panel", "Mauerwerkswand (Modellkörper)", "wall-panel", "Bauteile", [3,.24,2.7], "mat-concrete-block", ["wand", "mauer", "innenwand"]],
  ["straight-stairs", "Gerade Geschosstreppe", "stairs", "Bauteile", [1.1,4,2.8], "mat-concrete", ["treppe", "geschoss", "innen"]],
  ["flat-roof", "Flachdachplatte", "slab", "Dach & Fassade", [6,4,.24], "mat-concrete", ["dach", "platte"]],
  ["gable-roof", "Satteldach", "gable-roof", "Dach & Fassade", [8,6,2.2], "mat-anthracite-metal", ["dach", "giebel"]],
];

const exterior: Entry[] = [
  ["patio-table", "Runder Terrassentisch", "round-table", "Sitzmöbel", [1.1,1.1,.75], "mat-thermowood", ["tisch", "terrasse"]],
  ["patio-armchair", "Garten-Loungesessel mit Polster", "lounge-chair", "Sitzmöbel", [.85,.85,.8], "mat-thermowood", ["sessel", "garten", "lounge"]],
  ["picnic-table", "Picknicktisch mit Sitzbänken", "picnic-table", "Sitzmöbel", [1.8,1.6,.78], "mat-thermowood", ["tisch", "bank", "garten"]],
  ["planter-long", "Länglicher Pflanztrog", "planter", "Ausstattung", [1.5,.45,.5], "mat-corten", ["kübel", "pflanzen", "terrasse"]],
  ["raised-bed-small", "Gemüsehochbeet kompakt", "raised-bed", "Ausstattung", [1.2,.8,.85], "mat-larch", ["hochbeet", "gemüse"]],
  ["pool-lounger", "Poolliege mit Polster", "lounger", "Sitzmöbel", [2,.75,.48], "mat-fabric", ["pool", "liegen"]],
  ["pergola-large", "Freistehende Lamellenpergola", "pergola", "Bauteile", [5,4,2.8], "mat-anthracite-metal", ["terrasse", "überdachung", "lamellen"]],
  ["water-feature", "Längliches Zierwasserbecken", "water-basin", "Wasser", [3,1,.4], "mat-water", ["wasser", "teich", "brunnen"]],
];

function entries(rows: Entry[], scope: NonNullable<ObjectDefinition["scope"]>, prefix: string, start: number): ObjectDefinition[] {
  return rows.map(([id, name, objectType, category, [width, depth, height], materialId, keywords], i) => ({
    id: `obj-${prefix}-${id}`, name, objectType, category, scope,
    icon: scope === "Gebäude & Architektur" ? "⌂" : "▣",
    kind: category === "Wasser" ? "water" : scope === "Gebäude & Architektur" || objectType === "pergola" ? "building" : "furniture",
    shape: objectType === "round-table" ? "circle" : "rectangle",
    width, depth, height, materialId,
    layerId: category === "Wasser" ? "layer-water" : scope === "Gebäude & Architektur" || objectType === "pergola" ? "layer-building" : "layer-furniture",
    classification: `AGD-LIB-${start + i}`, unit: "Stk.",
    unitPrice: 0, carbonKgPerUnit: 0, estimateMissing: true, maintenanceCycle: "jährlich", keywords
  }));
}

export const EXTENDED_OBJECT_CATALOG = [
  ...entries(interior, "Innenraum", "interior", 100),
  ...entries(architecture, "Gebäude & Architektur", "architecture", 200),
  ...entries(exterior, "Außenraum", "exterior", 300)
];

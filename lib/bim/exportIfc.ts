import type { BimProperties, CadEntity, Layer } from "@/types/domain";

type IfcExportInput = {
  projectName: string;
  entities: CadEntity[];
  bim: BimProperties[];
  layers: Layer[];
};

function text(value: unknown) {
  return `'${String(value ?? "").replaceAll("'", "''")}'`;
}

function guid(seed: string) {
  let hash = 2166136261;
  for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const value = (hash >>> 0).toString(36).padStart(7, "0");
  return (value + "ALGREENBIMEXPORT").slice(0, 22).padEnd(22, "0");
}

export function exportProjectToIfc(input: IfcExportInput) {
  const lines: string[] = [];
  let id = 1;
  const next = (value: string) => { const ref = `#${id++}`; lines.push(`${ref}=${value};`); return ref; };
  const now = new Date();
  const owner = next("IFCPERSONANDORGANIZATION($,$,$,$,$)");
  const application = next("IFCAPPLICATION($,'ALGREEN', 'AL Green Design', '3.1')");
  const history = next(`IFCOWNERHISTORY(${owner},${application},$,.ADDED.,$,$,$,${Math.floor(now.getTime() / 1000)})`);
  const project = next(`IFCPROJECT('${guid(input.projectName)}',${history},${text(input.projectName)},'AL Green Design BIM export',$,$,$,$,$)`);
  const site = next(`IFCSITE('${guid("site")}',${history},'Grundstück',$,$,$,$,$,.ELEMENT.,$,$,$,$,$)`);
  const building = next(`IFCBUILDING('${guid("building")}',${history},'Gebäude',$,$,$,$,$,.ELEMENT.,$,$,$)`);
  const layerRefs = new Map<string, string>();
  for (const layer of input.layers) {
    layerRefs.set(layer.id, next(`IFCBUILDINGSTOREY('${guid(layer.id)}',${history},${text(layer.name)},'AL Green Geschoss',${layer.elevation.toFixed(6)},$,$,$,.ELEMENT.)`));
  }
  const elementRefs: Array<{ ref: string; layer: string }> = [];
  for (const entity of input.entities.filter(item => item.visible)) {
    const bim = input.bim.find(item => item.entityId === entity.id);
    const type = entity.metadata?.structuralType === "beam" ? "IFCBEAM" :
      entity.metadata?.structuralType === "column" ? "IFCCOLUMN" :
      entity.kind === "wall" ? "IFCWALL" :
      entity.kind === "building" ? "IFCBUILDINGELEMENTPROXY" :
      entity.kind === "surface" ? "IFCSLAB" :
      entity.kind === "furniture" ? "IFCFURNISHINGELEMENT" : "IFCBUILDINGELEMENTPROXY";
    const ref = next(`${type}('${guid(entity.id)}',${history},${text(entity.name)},${text(bim?.classification ?? entity.kind)},$,$,$,$,.ELEMENT.)`);
    elementRefs.push({ ref, layer: entity.layerId });
    const dimensions = next(`IFCPROPERTYSET('${guid(entity.id + ":props")}',${history},'ALGreen_Bauteildaten',$,(${next(`IFCPROPERTYSINGLEVALUE('Breite',$,IFCLENGTHMEASURE(${entity.width.toFixed(6)}),$)` )},${next(`IFCPROPERTYSINGLEVALUE('Tiefe',$,IFCLENGTHMEASURE(${entity.depth.toFixed(6)}),$)` )},${next(`IFCPROPERTYSINGLEVALUE('Höhe',$,IFCLENGTHMEASURE(${entity.height.toFixed(6)}),$)` )},${next(`IFCPROPERTYSINGLEVALUE('BIM_Kategorie',$,IFCTEXT(${text(bim?.category ?? "nicht erfasst")}),$)` )},${next(`IFCPROPERTYSINGLEVALUE('Phase',$,IFCTEXT(${text(bim?.phase ?? "Neubau")}),$)` )}))`);
    next(`IFCRELDEFINESBYPROPERTIES('${guid(entity.id + ":rel")}',${history},$,$,(${ref}),${dimensions})`);
  }
  next(`IFCRELAGGREGATES('${guid("project-site")}',${history},$,$,${project},(${site}))`);
  next(`IFCRELAGGREGATES('${guid("site-building")}',${history},$,$,${site},(${building}))`);
  if (layerRefs.size) next(`IFCRELAGGREGATES('${guid("building-storeys")}',${history},$,$,${building},(${[...layerRefs.values()].join(",")}))`);
  for (const [layerId, storey] of layerRefs) {
    const contained = elementRefs.filter(item => item.layer === layerId).map(item => item.ref);
    if (contained.length) next(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(layerId + ":contained")}',${history},$,$,(${contained.join(",")}),${storey})`);
  }
  const header = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('AL Green Design BIM export'),'2;1');\nFILE_NAME('AL_Green_Design.ifc',(NOW),('AL Green'),('AL Green Design'),'AL Green Design','AL Green Design','');\nFILE_SCHEMA(('IFC2X3'));\nENDSEC;\nDATA;";
  return header + "\n" + lines.join("\n") + "\nENDSEC;\nEND-ISO-10303-21;";
}

export function downloadProjectIfc(input: IfcExportInput) {
  const content = exportProjectToIfc(input);
  const blob = new Blob([content], { type: "application/x-step;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "AL_Green_Design.ifc";
  anchor.click();
  URL.revokeObjectURL(url);
}

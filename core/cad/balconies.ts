import type { CadEntity, Vec2 } from "@/types/domain";

export type Balcony = {
  rail: "glass" | "iron" | "stone" | "open";
  depth: number;
  width: number;
  offset: number;
  shade: boolean;
};

const limit = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export function balconySettings(body: CadEntity, face: number, input: Partial<Balcony>): Balcony | null {
  const count = body.points.length;
  if (!body.metadata?.massing || !Number.isInteger(face) || face < 0 || face >= count) return null;
  const a = body.points[face], b = body.points[(face+1)%count];
  const length = Math.hypot(b.x-a.x,b.y-a.y);
  if (!Number.isFinite(length) || length < 1.2 || body.height < 1.5) return null;
  const width = limit(input.width,1.2,length,Math.min(length,4.2));
  const reach = (length-width)/2;
  const rail = input.rail === "iron" || input.rail === "stone" || input.rail === "open" ? input.rail : "glass";
  return {rail, width, depth:limit(input.depth,.55,4,1.65),offset:limit(input.offset,-reach,reach,0),
    shade:input.shade===true && body.height>=2.8};
}

export function balconies(body: CadEntity) {
  const result: Record<number,Balcony> = {};
  if (!body.metadata?.massingBalconies) return result;
  let parsed:unknown;
  try { parsed=JSON.parse(String(body.metadata.massingBalconies)); } catch { return result; }
  if (!parsed || typeof parsed!=="object") return result;
  for (const [key,item] of Object.entries(parsed)) {
    if (!item || typeof item!=="object" || !/^\d+$/.test(key)) continue;
    const valid=balconySettings(body,Number(key),item);
    if(valid) result[Number(key)]=valid;
  }
  return result;
}

export function editBalcony(body: CadEntity, face: number, patch: Partial<Balcony>|null) {
  const values=balconies(body);
  const next=patch && balconySettings(body,face,{...values[face],...patch});
  if(next) values[face]=next;
  else delete values[face];
  return { ...body.metadata, massingBalconies: JSON.stringify(values) };
}

// Rebuild from the current host points, even after rotation, mirroring or a
// change of footprint. Both drawing views share these same support corners.
export function balconyPlans(body: CadEntity) {
  const pts=body.points;
  if (!body.metadata?.massingBalconies || pts.length<3) return [];
  const area=pts.reduce((a,p,i)=>a+p.x*pts[(i+1)%pts.length].y-p.y*pts[(i+1)%pts.length].x,0);
  return Object.entries(balconies(body)).map(([key,settings])=>{
    const index=Number(key), a=pts[index], b=pts[(index+1)%pts.length];
    const angle=Math.atan2(b.y-a.y,b.x-a.x);
    const u={x:Math.cos(angle),y:Math.sin(angle)};
    const normal={x:u.y*Math.sign(area),y:-u.x*Math.sign(area)};
    const at=(s:number,z:number):Vec2=>({
      x:(a.x+b.x)/2+(settings.offset+s)*u.x+z*normal.x,
      y:(a.y+b.y)/2+(settings.offset+s)*u.y+z*normal.y,
    });
    const half=settings.width/2, d=settings.depth;
    return {index,settings,angle,at,corners:[at(-half,0),at(half,0),at(half,d),at(-half,d)]};
  });
}

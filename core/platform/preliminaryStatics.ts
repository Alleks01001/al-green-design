import type { CadEntity } from "@/types/domain";

export function isStructuralCandidate(entity: CadEntity) {
  return entity.kind === "building" || entity.kind === "wall";
}

// Idealized simply supported single-span beam under full-span uniform vertical
// load. Input is total line load including self-weight. This is not a resistance
// calculation, a load combination, or a code-compliant structural verification.
// Reference: University of Colorado, Introductory Engineering Design, ch. 14.
export function uniformBeamForces(spanM: number, lineLoadKNm: number) {
  if (!Number.isFinite(spanM) || spanM <= 0 || !Number.isFinite(lineLoadKNm) || lineLoadKNm < 0) return null;
  const reactionKN = lineLoadKNm * spanM / 2;
  const momentKNm = lineLoadKNm * spanM * spanM / 8;
  if (!Number.isFinite(reactionKN) || !Number.isFinite(momentKNm)) return null;
  return { reactionKN, shearKN: reactionKN, momentKNm };
}

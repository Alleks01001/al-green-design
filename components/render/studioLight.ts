import * as THREE from "three";
import type { RenderPreset } from "@/types/domain";

// Colours are authored in sRGB; Three converts the panorama to linear light
// when sampling it for the background and for rough material reflections.
const palettes = {
  daylight:      [0x4583c5,0xdbe7ed,0x758770,0x384c39,0x84906e,0xfff9e4],
  "golden-hour": [0x607cb2,0xf6b586,0x876b58,0x413b30,0x857055,0xffe6bc],
  overcast:      [0x96a6b0,0xe7eaef,0x85928a,0x4d6353,0x78896a,0xffffff],
  night:         [0x0b162e,0x3c5173,0x26374a,0x0f1922,0x1d2b37,0xafd9ff],
};

export function studioSky(preset: RenderPreset, sun: THREE.Vector3) {
  const width = 512, height = width / 2;
  const pixels = new Uint8Array(width * height * 4);
  const [zenith, haze, hills, woods, ground, glow] = palettes[preset].map(hex => new THREE.Color(hex).convertLinearToSRGB());
  const colour = new THREE.Color();
  const light = sun.clone().normalize();
  const night = preset === "night", grey = preset === "overcast";
  for (let x = 0; x < width; x++) {
    // All horizon functions are periodic so the equirectangular seam stays invisible.
    const a = ((x + .5) / width - .5) * 2 * Math.PI;
    const dx = Math.cos(a), dz = Math.sin(a);
    const ridge = .085 + .031*Math.sin(5*a) + .019*Math.cos(9*a) + .007*Math.sin(32*a);
    const crown = .035 + .013*Math.cos(13*a) + .009*Math.sin(69*a) + .009*Math.cos(133*a);
    const facing = light.x * dx + light.z * dz;
    for (let y = 0; y < height; y++) {
      const b = ((y + .5) / height - .5) * Math.PI;
      const h = Math.sin(b), r = Math.cos(b);
      if (h < 0) colour.copy(haze).lerp(ground, Math.min(1, -h * 4));
      else {
        const d = Math.max(0, Math.min(1, r * facing + h * light.y));
        colour.copy(haze).lerp(zenith, Math.pow(h, .61));
        if (!grey) colour.lerp(glow, Math.min(1, .34*d**12 + .45*d**180 + .96*d**2300));
        const blur = THREE.MathUtils.smoothstep;
        colour.lerp(hills, 1 - blur(h, ridge-.008, ridge+.012));
        colour.lerp(woods, 1 - blur(h, crown-.004, crown+.006));
        colour.lerp(haze, (night ? .32 : .57) * Math.max(0,1-h*11));
      }
      const offset = (y * width + x) * 4;
      pixels[offset] = Math.round(colour.r * 255);
      pixels[offset+1] = Math.round(colour.g * 255);
      pixels[offset+2] = Math.round(colour.b * 255);
      pixels[offset+3] = 255;
    }
  }
  const map = new THREE.DataTexture(pixels, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

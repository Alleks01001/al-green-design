import * as THREE from "three";

type Water = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

// One planar pass shared by coplanar pools. Only the presentation camera
// uses this buffer. The design viewport always keeps its normal render path.
export function poolReflection(scene: THREE.Scene, renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera, surfaces: Water[], width: number) {
  if (!surfaces.length || !renderer.setRenderTarget) return;
  const planeY = surfaces[0].position.y + surfaces[0].geometry.boundingBox!.max.y;
  if (camera.position.y <= planeY+.01) return;
  const target = new THREE.WebGLRenderTarget(width, width, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
  });
  const eye = new THREE.PerspectiveCamera();
  const projection = new THREE.Matrix4();
  const yPlane = new THREE.Plane(new THREE.Vector3(0,1,0),-planeY-.002);
  const local = new THREE.Plane(), clip = new THREE.Vector4(), farPoint = new THREE.Vector4();
  const forward = new THREE.Vector3();

  for(const water of surfaces) {
    if(Math.abs(water.position.y+water.geometry.boundingBox!.max.y-planeY)>.01)continue;
    water.material.onBeforeCompile=shader=>{
      shader.uniforms.poolImage={value:target.texture};
      shader.uniforms.poolCamera={value:projection};
      shader.vertexShader="uniform mat4 poolCamera; varying vec4 poolCoord; varying float poolTop;\n"+shader.vertexShader.replace(
        "#include <project_vertex>",`#include <project_vertex>
        poolCoord=poolCamera*modelMatrix*vec4(transformed,1.);
        poolTop=normal.y;`);
      shader.fragmentShader="uniform sampler2D poolImage; varying vec4 poolCoord; varying float poolTop;\n"+shader.fragmentShader.replace(
        "#include <opaque_fragment>",`if(poolTop>.9 && poolCoord.w>.01){
          vec2 uvMirror=poolCoord.xy/poolCoord.w*.5+.5;
          vec3 upWorld=inverseTransformDirection(normal,viewMatrix);
          uvMirror+=upWorld.xz*.011;
          float grazing=1.0-max(0.0,dot(normal,normalize(vViewPosition)));
          float fade=smoothstep(.0,.04,min(min(uvMirror.x,uvMirror.y),min(1.-uvMirror.x,1.-uvMirror.y)));
          outgoingLight=mix(outgoingLight,texture2D(poolImage,uvMirror).rgb*vec3(.85,.96,1.),fade*(.22+.68*pow(grazing,2.0)));
        }
        #include <opaque_fragment>`);
    };
  }
  return {
    render() {
      eye.position.copy(camera.position);
      eye.position.y=2*planeY-camera.position.y;
      camera.getWorldDirection(forward);
      forward.y*=-1;
      eye.up.set(0,1,0).applyQuaternion(camera.quaternion);
      eye.up.y*=-1;
      eye.lookAt(forward.add(eye.position));
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix);
      // Mirroring reverses the camera's right vector. Project world coordinates
      // through the reflected camera, including the architectural lens shift.
      projection.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
      local.copy(yPlane).applyMatrix4(eye.matrixWorldInverse);
      clip.set(local.normal.x,local.normal.y,local.normal.z,local.constant);
      farPoint.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(camera.projectionMatrixInverse);
      const divisor = clip.dot(farPoint);
      if(Math.abs(divisor)<1e-6) return;
      clip.multiplyScalar(2/divisor);
      const m=eye.projectionMatrix.elements;
      m[2]=clip.x; m[6]=clip.y; m[10]=clip.z+1; m[14]=clip.w;
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      const last = renderer.getRenderTarget();
      const shadow=renderer.shadowMap.autoUpdate;
      const visible=surfaces.map(o=>o.visible);
      try {
        surfaces.forEach(o=>{o.visible=false;});
        renderer.shadowMap.autoUpdate=false;
        renderer.setRenderTarget(target);
        renderer.render(scene,eye);
      } finally {
        renderer.setRenderTarget(last);
        renderer.shadowMap.autoUpdate=shadow;
        surfaces.forEach((o,i)=>{o.visible=visible[i];});
      }
    },
    dispose(){ target.dispose(); }
  };
}

import * as THREE from "three";
import type { Wax } from "./lava";

// Only march through the lamp's glass volume. Smooth unions let the wax form
// a connecting neck, then separate, rather than drawing overlapping spheres.
export function waxMaterial(wax: Wax[]) {
  const material = new THREE.ShaderMaterial({
    uniforms: { blobs: { value: wax.map(() => new THREE.Vector4()) }, stretch: { value: wax.map(() => 1) } },
    transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      varying vec3 hit;
      varying vec3 eye;
      void main() {
        hit = position;
        vec3 offset = cameraPosition - modelMatrix[3].xyz;
        eye = vec3(dot(offset, modelMatrix[0].xyz), dot(offset, modelMatrix[1].xyz), dot(offset, modelMatrix[2].xyz));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec4 blobs[3];
      uniform float stretch[3];
      varying vec3 hit;
      varying vec3 eye;
      float smoothUnion(float a, float b) {
        float h = clamp(0.5 + 0.5 * (b-a) / 0.009, 0.0, 1.0);
        return mix(b, a, h) - 0.009*h*(1.0-h);
      }
      float wax(vec3 p) {
        float d = length((p-vec3(0.,-.054,0.))*vec3(1.,2.7,1.)) - .029;
        for(int i=0; i<3; ++i) {
          vec3 q = p - blobs[i].xyz;
          float s = stretch[i];
          q *= vec3(sqrt(s), 1./s, sqrt(s));
          d = smoothUnion(d, (length(q)-blobs[i].w)/max(1.,s));
        }
        float radius = mix(.042,.028,clamp((p.y+.062)/.15,0.,1.));
        return max(d, max(length(p.xz)-radius, max(-.061-p.y,p.y-.084)));
      }
      void main() {
        vec3 dir = normalize(hit-eye);
        vec3 p = hit + dir * 0.0002;
        for(int i=0; i<40; ++i) {
          if(any(greaterThan(abs(p),vec3(.0452,.0882,.0452)))) discard;
          float d = wax(p);
          if (d < .0006) {
            float e = .0012;
            vec3 n=normalize(vec3(
              wax(p+vec3(e,0.,0.))-wax(p-vec3(e,0.,0.)),
              wax(p+vec3(0.,e,0.))-wax(p-vec3(0.,e,0.)),
              wax(p+vec3(0.,0.,e))-wax(p-vec3(0.,0.,e))));
            float shade = .47 + .46*max(0., dot(n,normalize(vec3(.4,1.,.7))));
            float rim = pow(1.-max(0.,dot(n,-dir)),2.0);
            gl_FragColor = vec4(mix(vec3(1.,.24,.05),vec3(1.,.79,.30),clamp(shade-.28*rim,0.,1.)),1.);
            return;
          }
          p += dir*clamp(d*.72,.0006,.010);
        }
        discard;
      }
    `,
  });
  updateWaxMaterial(material, wax);
  return material;
}

export function updateWaxMaterial(material: THREE.ShaderMaterial, wax: Wax[]) {
  for (const [i, blob] of wax.entries()) {
    material.uniforms.blobs.value[i].set(blob.x, blob.y, blob.z, blob.radius);
    material.uniforms.stretch.value[i] = 1.12 + Math.min(.55, Math.abs(blob.velocity) * 15) + Math.sin(blob.phase * .83) * .13;
  }
}

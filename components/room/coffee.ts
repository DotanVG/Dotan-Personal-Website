import * as THREE from "three";
import { MUG_LINER as liner } from "./layout";

const lip = liner.centerY + liner.height / 2;
const floor = lip - liner.height;
const taper = (liner.top - liner.bottom) / liner.height;
const lifetime = 0.38;
const drainRate = 0.17;
const perDrop = 0.003;
const full = 0.045;
const ring = Array.from({ length: 33 }, (_, i) => {
  const a = i * Math.PI / 16;
  return [Math.cos(a), -Math.sin(a)];
});

export class Coffee {
  static readonly limit = 16;
  level = full;
  get spilled() { return this.level < full; }
  private readonly up = new THREE.Vector3();
  private readonly inverse = new THREE.Quaternion();
  private readonly transform = new THREE.Object3D();
  private readonly drops = Array.from({ length: Coffee.limit }, () => ({
    p: new THREE.Vector3(), v: new THREE.Vector3(), age: 1,
  }));
  private pending = 0;
  private dirty = true;

  reset() {
    this.level = full;
    this.pending = 0;
    this.dirty = true;
    for (const d of this.drops) d.age = 1;
  }

  update(surface: THREE.Mesh, stream: THREE.InstancedMesh, mug: THREE.Object3D, dt: number, resetting: boolean) {
    const q = mug.quaternion;
    const up = this.up;
    const normal = this.transform.position.set(0, 1, 0).applyQuaternion(this.inverse.copy(q).invert());
    if (this.dirty || !normal.equals(up)) {
      up.copy(normal);
      const side = Math.hypot(up.x, up.z);
      // At the lowest point on the rim, the liquid plane first meets open air.
      const capacity = up.y <= 0 ? floor : Math.max(floor, lip - liner.top * side / up.y);
      const loss = resetting ? 0 : Math.min(Math.max(0, this.level - capacity), dt * drainRate);
      this.level -= loss;
      this.dirty = loss > 0 || resetting;
      surface.visible = this.level > floor + 1e-6;
      if (surface.visible) {
        const vertices = surface.geometry.attributes.position;
        const normals = surface.geometry.attributes.normal;
        // Intersect the plane with each generator of the tapered ceramic wall.
        const slope = Math.max(1e-6, up.y, side * liner.top / (lip - this.level));
        vertices.setXYZ(0, 0, this.level, 0);
        for (let i = 0; i < ring.length; i++) {
          const [x, z] = ring[i];
          const k = (up.x * x + up.z * z) / slope;
          // A steep pour exposes the uphill portion of the ceramic floor.
          const r = Math.min((liner.bottom + taper * (this.level - floor)) / (1 + k * taper),
            k > 0 ? (this.level - floor) / k : Infinity);
          const y = this.level - k * r;
          vertices.setXYZ(i + 1, x * r, y, z * r);
        }
        normal.set(up.x, slope, up.z).normalize();
        for (let i = 0; i < normals.count; i++) normals.setXYZ(i, normal.x, normal.y, normal.z);
        vertices.needsUpdate = normals.needsUpdate = true;
      }
      this.pending = loss ? this.pending + loss : 0;
      for (const d of this.drops) {
        if (this.pending < perDrop) break;
        if (d.age < lifetime) continue;
        this.pending -= perDrop;
        const x = side ? -up.x / side : 1, z = side ? -up.z / side : 0;
        d.p.set(x * 0.044, lip, z * 0.044).applyQuaternion(q).add(mug.position);
        d.v.set(x * 0.35, 0.1, z * 0.35).applyQuaternion(q);
        // Offset release times within a slow frame instead of stacking drops.
        d.age = -dt + Math.min(dt, this.pending / drainRate);
      }
    }
    let count = 0;
    for (const d of this.drops) {
      if (d.age >= lifetime) continue;
      const elapsed = Math.min(dt, dt + d.age);
      d.age += dt;
      if (d.age >= lifetime) continue;
      d.v.y -= 9.81 * elapsed;
      d.p.addScaledVector(d.v, elapsed);
      if (d.p.y < 0) { d.age = 1; continue; }
      const t = this.transform;
      t.position.copy(d.p);
      t.scale.set(1, 1 + d.age * 6, 1).multiplyScalar(Math.min(1, (lifetime - d.age) * 10));
      t.updateMatrix();
      stream.setMatrixAt(count++, t.matrix);
    }
    stream.visible = count > 0;
    stream.count = count;
    if (count) stream.instanceMatrix.needsUpdate = true;
  }
}

import * as THREE from "three";
import { COLLIDERS, MUG_LINER as liner } from "./layout";

const radius = liner.top;
const lip = liner.centerY + liner.height / 2;
const floor = lip - liner.height;
const g = 9.81, dt = 1 / 240;
const sectors = 16, arc = 2 * Math.PI / sectors;
const area = Math.PI * (liner.bottom ** 2 + liner.bottom * radius + radius ** 2) / 3;
const full = area * (liner.height - 0.005);
const radial = [0, 0.4, 0.8, 1];
const axis = new THREE.Vector3(0, 1, 0);

// Equivalent-area cylindrical columns. The centre disk and two annuli share
// faces. Each face carries its own inertial velocity, positive from a to b.
const cells = Array.from({ length: 33 }, (_, i) => {
  const ring = Math.ceil(i / sectors);
  const angle = (i - 1) * arc;
  const r = ring ? ring * radius / 2.5 : 0;
  const fraction = ring ? (ring * 0.32) / sectors : 0.04;
  return { x: r * Math.cos(angle), z: -r * Math.sin(angle), area: area * fraction };
});
const faces: { a: number; b: number; width: number; distance: number }[] = [];
function connect(a: number, b: number, width: number) {
  faces.push({ a, b, width, distance: Math.hypot(cells[b].x - cells[a].x, cells[b].z - cells[a].z) });
}
for (let i = 1; i <= sectors; i++) {
  connect(0, i, 0.2 * radius * arc);
  connect(i, i + sectors, 0.6 * radius * arc);
  for (const j of [0, sectors]) connect(i + j, i % sectors + 1 + j, radius * 0.4);
}

const tops = COLLIDERS.map(({ c, h, rotY }) => ({
  c, h, y: c[1] + h[1], cos: Math.cos(rotY), sin: Math.sin(rotY),
}));

function fall(p: THREE.Vector3, v: THREE.Vector3) {
  const old = p.y;
  v.y -= g * dt;
  p.addScaledVector(v, dt);
  let contact = 0;
  for (const t of tops) {
    if (old < t.y || p.y > t.y || t.y <= contact) continue;
    const x = p.x - t.c[0], z = p.z - t.c[2];
    if (Math.abs(x * t.cos - z * t.sin) <= t.h[0] && Math.abs(x * t.sin + z * t.cos) <= t.h[2]) contact = t.y;
  }
  return contact;
}

function parcel() {
  return { p: new THREE.Vector3(), v: new THREE.Vector3(), age: 2, radius: 0, hit: false, sequence: 0, splittableVolume: 0 };
}

export class Coffee {
  static readonly limit = 96;
  readonly depths = new Float64Array(cells.length);
  private readonly speed = new Float64Array(faces.length);
  private readonly delta = new Float64Array(cells.length);
  private readonly previous = new THREE.Vector3();
  private readonly velocity = new THREE.Vector3();
  private readonly local = new THREE.Vector3();
  private readonly inverse = new THREE.Quaternion();
  private readonly pose = new THREE.Quaternion();
  private readonly origin = new THREE.Vector3();
  private readonly tip = new THREE.Vector3();
  private readonly probe = new THREE.Vector3();
  private readonly temp = new THREE.Vector3();
  private readonly matrix = new THREE.Object3D();
  static readonly dropLimit = 16;
  private readonly jets = Array.from({ length: Coffee.limit }, parcel);
  private readonly drops = Array.from({ length: Coffee.dropLimit }, parcel);
  private nextDrop = 0;
  private lastDrop = -10;
  detachedVolume = 0;
  rebounds = 0;
  private initialized = false;
  private remainder = 0;
  private ticks = 0;
  private flow = 0;
  private flowX = 0;
  private flowZ = 0;
  private lift = 0;
  private axialSpeed = 0;
  private quiet = 0;
  spilledVolume = 0;
  impacts = 0;
  get retainedVolume() { return this.depths.reduce((sum, h, i) => sum + h * cells[i].area, 0); }
  get spilled() { return this.spilledVolume > 0; }

  constructor() { this.reset(); }

  reset() {
    this.depths.fill(full / area);
    this.speed.fill(0);
    this.velocity.setScalar(0);
    this.initialized = false;
    this.flowX = this.flowZ = this.lift = this.axialSpeed = 0;
    this.remainder = this.ticks = this.flow = this.quiet = this.spilledVolume = this.impacts = 0;
    this.nextDrop = this.detachedVolume = this.rebounds = 0;
    this.lastDrop = -10;
    for (const j of this.jets) j.age = 2;
    for (const d of this.drops) d.age = 2;
  }

  private rim(i: number) {
    return 1.5 * this.depths[i] - 0.5 * this.depths[i - sectors];
  }

  private advance(force: THREE.Vector3) {
    const h = this.depths;
    this.delta.fill(0);
    // Integrate the tangential pressure gradient. Cap participating depth for
    // short waves in deep water, and limit donor flux to keep dry cells positive.
    const gravity = Math.max(1, -force.y);
    let motion = 0;
    for (let k = 0; k < faces.length; k++) {
      const { a, b, width, distance } = faces[k];
      const head = force.x * (cells[b].x - cells[a].x) + force.z * (cells[b].z - cells[a].z)
        + gravity * (h[a] - h[b]) + Math.max(0, force.y) * (b > sectors && a <= sectors ? radius : 0);
      const u = this.speed[k] = THREE.MathUtils.clamp((this.speed[k] + dt * head / distance) * 0.95, -1.4, 1.4);
      const source = u > 0 ? a : b;
      const flux = u * Math.min(width * dt * Math.min(0.012, h[source]), h[source] * cells[source].area / (source ? 6 : 24));
      this.delta[a] -= flux;
      this.delta[b] += flux;
      motion += Math.abs(flux);
    }
    for (let i = 0; i < h.length; i++) h[i] += this.delta[i] / cells[i].area;

    // Free overflow integrated across the wet portion of the circumference.
    // During inversion, integrate axial travel across the air gap before
    // releasing anything. Upright handling can make waves but cannot pour.
    const up = 1 - 2 * (this.pose.x ** 2 + this.pose.z ** 2);
    this.axialSpeed = up < 0 ? Math.max(0, this.axialSpeed + force.y * dt) : 0;
    this.lift = up < 0 ? Math.min(liner.height, this.lift + this.axialSpeed * dt) : 0;
    let loss = 0;
    for (let i = sectors + 1; i < h.length; i++) {
      const head = this.rim(i) + this.lift - liner.height;
      if (up >= 1 - 1e-10 || head <= (up < 0 ? 0 : 0.0006)) continue;
      // A sub-millimetre meniscus stops the weir tail from dripping forever.
      const excess = Math.min(h[i], head);
      const discharge = radius * arc * dt * (0.42 * Math.sqrt(2 * g * excess) * excess
        + Math.min(1.4, this.axialSpeed) * h[i] * 0.45);
      const volume = Math.min(h[i] * cells[i].area, discharge);
      if (!volume) continue;
      h[i] -= volume / cells[i].area;
      loss += volume;
      this.flowX += cells[i].x * volume;
      this.flowZ += cells[i].z * volume;
    }
    this.spilledVolume += loss;
    this.flow += loss;
    if (this.lift === liner.height && loss && full - this.spilledVolume < 0.000001) {
      this.flow += this.retainedVolume;
      this.spilledVolume += this.retainedVolume;
      h.fill(0);
    }
    this.quiet = motion + loss < 1e-12 ? this.quiet + 1 : 0;
    this.ticks++;
    if (this.ticks % 2 === 0 && this.flow > 0) {
      let x = this.flowX, z = this.flowZ;
      const length = Math.hypot(x, z);
      if (length < 1e-16) { x = 1; z = 0; } else { x /= length; z /= length; }
      this.emit(x, z);
    }
  }

  private emit(x: number, z: number) {
    const j = this.jets[(this.ticks / 2) % Coffee.limit];
    const rate = this.flow / (2 * dt);
    const speed = Math.cbrt(2 * g * rate / (radius * arc));
    j.age = 0;
    j.hit = false;
    j.sequence = this.ticks;
    j.splittableVolume = this.flow;
    j.radius = Math.min(0.009, Math.sqrt(rate / (Math.PI * speed)));
    j.p.set(x * (radius + 0.002), lip, z * (radius + 0.002)).applyQuaternion(this.pose).add(this.origin);
    j.v.set(x * speed, 0, z * speed).applyQuaternion(this.pose).add(this.velocity);
    this.tip.copy(j.p);
    // Fast changes in the outgoing velocity shear a bead off the lip.
    const prior = this.jets[(this.ticks / 2 + Coffee.limit - 1) % Coffee.limit];
    if (prior.sequence === this.ticks - 2 && prior.age < 0.1 && !prior.hit) {
      const shear = this.temp.subVectors(j.v, prior.v);
      shear.y -= g * 2 * dt;
      if (shear.length() > 0.24) this.detach(j, false);
    }
    this.flow = this.flowX = this.flowZ = 0;
  }

  private detach(j: ReturnType<typeof parcel>, impact: boolean) {
    // Split a finite share of this parcel, never debit the mug twice. The
    // interval and pool cap limit strong impacts without displacing live drops.
    if (this.ticks - this.lastDrop < 6) return;
    if (!j.splittableVolume) return;
    const d = this.drops[this.nextDrop];
    const volume = Math.min(j.splittableVolume * 0.12, 2.7e-7);
    if (d.age < 0.4 || volume < 2e-8) return;
    this.nextDrop = (this.nextDrop + 1) % Coffee.dropLimit;
    this.lastDrop = this.ticks;
    j.radius *= Math.sqrt(1 - volume / j.splittableVolume);
    j.splittableVolume = 0; // This parcel has paid its single detachment allowance.
    this.detachedVolume += volume;
    d.age = 0;
    d.hit = false;
    d.radius = Math.cbrt(3 * volume / (4 * Math.PI));
    d.p.copy(j.p);
    d.v.copy(j.v);
    const side = this.nextDrop % 2 ? 1 : -1;
    if (impact) {
      // Redirect part of the incident energy above the contact plane.
      const speed = Math.min(1.6, -j.v.y);
      const angle = side * (0.48 + 0.2 * (this.nextDrop % 4));
      d.p.y += d.radius;
      d.v.multiplyScalar(0.48).applyAxisAngle(axis, angle);
      d.v.y = speed * (0.42 + 0.08 * (this.nextDrop % 3));
    } else {
      d.v.sub(this.velocity).applyAxisAngle(axis, side * 0.6).add(this.velocity);
    }
  }

  private flight() {
    for (const d of this.drops) {
      if (d.age >= 0.4) continue;
      d.age += dt;
      const contact = fall(d.p, d.v);
      if (d.p.y > contact + d.radius || d.v.y >= 0) continue;
      if (d.hit || d.v.y > -0.35) { d.age = 2; continue; }
      d.p.y = contact + d.radius;
      d.v.multiplyScalar(0.56);
      d.v.y *= -0.6;
      d.hit = true;
      this.rebounds++;
    }
    for (const j of this.jets) {
      if (j.age >= 0.79) continue;
      j.age += dt;
      if (j.hit) continue;
      const contact = fall(j.p, j.v);
      const p = j.p;
      if (p.y <= contact) {
        this.impacts++;
        j.hit = true;
        j.age = 0.5;
        p.y = contact + 0.0006;
        if (j.v.y < -0.75) this.detach(j, true);
      }
    }
  }

  private drawStream(stream: THREE.InstancedMesh, splash: THREE.InstancedMesh) {
    let count = 0;
    const t = this.matrix;
    for (let i = 0; i < this.jets.length; i++) {
      const j = this.jets[i];
      if (j.age >= 0.79 || j.radius < 0.00025) continue;
      const next = this.jets[(i + 1) % Coffee.limit];
      const end = next.sequence === j.sequence + 2 && next.age < 0.79 ? next.p : this.tip;
      const r = j.radius;
      t.position.copy(j.p);
      t.quaternion.identity();
      if (j.hit) {
        const width = r * 2.8 * Math.min(1, (0.79 - j.age) * 7);
        t.scale.set(width, 0.00045, width);
      } else {
        const delta = this.temp.subVectors(end, j.p);
        const distance = delta.length();
        if (distance > 1e-6 && distance < 0.075 && (end !== this.tip || this.ticks - j.sequence <= 2)) {
          t.position.lerp(end, 0.5);
          t.quaternion.setFromUnitVectors(axis, delta.normalize());
          t.scale.set(r, distance + r, r);
        } else t.scale.set(r, r * 2, r);
      }
      t.updateMatrix();
      stream.setMatrixAt(count++, t.matrix);
    }
    stream.visible = count > 0;
    stream.count = count;
    if (count) stream.instanceMatrix.needsUpdate = true;

    count = 0;
    for (const d of this.drops) {
      if (d.age >= 0.4) continue;
      const stretch = Math.min(1.5, 1 + d.v.length() * 0.24);
      const width = d.radius / Math.sqrt(stretch);
      t.position.copy(d.p);
      t.scale.set(width, stretch * d.radius, width);
      t.quaternion.setFromUnitVectors(axis, this.temp.copy(d.v).normalize());
      t.updateMatrix();
      splash.setMatrixAt(count++, t.matrix);
    }
    splash.visible = count > 0;
    splash.count = count;
    if (count) splash.instanceMatrix.needsUpdate = true;
  }

  private drawSurface(mesh: THREE.Mesh) {
    const positions = mesh.geometry.attributes.position;
    mesh.visible = this.retainedVolume > 1e-7;
    if (!mesh.visible) return;
    for (let i = 0; i < positions.count; i++) {
      const ring = Math.floor(i / 33), a = (i % 33) / 2;
      const left = Math.floor(a) % sectors + 1, right = left % sectors + 1;
      const offset = ring === 2 ? sectors : 0;
      const h = ring === 0 ? this.depths[0] : ring === 3
        ? THREE.MathUtils.lerp(this.rim(left + sectors), this.rim(right + sectors), a % 1)
        : THREE.MathUtils.lerp(this.depths[left + offset], this.depths[right + offset], a % 1);
      const depth = THREE.MathUtils.clamp(h + this.lift, 0, liner.height);
      const r = (liner.bottom + (radius - liner.bottom) * depth / liner.height) * radial[ring];
      positions.setXYZ(i, r * Math.cos(a * arc), floor + (depth < 0.0001 ? -0.0002 : depth), -r * Math.sin(a * arc));
    }
    positions.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }

  update(surface: THREE.Mesh, stream: THREE.InstancedMesh, mug: THREE.Object3D, elapsed: number, resetting: boolean, splash: THREE.InstancedMesh) {
    const { quaternion: q, position: p } = mug;
    // Differentiate a point above the centre to include angular acceleration.
    const tip = this.probe.set(0, 0.025, 0).applyQuaternion(q).add(p);
    if (!this.initialized || resetting) {
      if (resetting) {
        this.speed.fill(0);
        this.lift = this.axialSpeed = 0;
      }
      this.previous.copy(tip);
      this.velocity.setScalar(0);
      this.pose.copy(q);
      this.origin.copy(p);
      this.initialized = true;
      this.drawSurface(surface);
      this.drawStream(stream, splash);
      return;
    }
    if (elapsed <= 0) return;
    const v = this.temp.subVectors(tip, this.previous).divideScalar(elapsed);
    const force = this.local.copy(this.velocity).sub(v).divideScalar(elapsed).clampLength(0, 22);
    this.previous.copy(tip);
    this.velocity.copy(v).clampLength(0, 7);
    if (this.quiet > 200 && !stream.visible && !splash.visible && !force.lengthSq() && q.equals(this.pose)) return;
    if (force.lengthSq() || !q.equals(this.pose)) this.quiet = 0;
    force.y -= g;
    this.remainder += Math.min(elapsed, 0.05);
    const steps = Math.floor(this.remainder / dt);
    this.remainder -= steps * dt;
    for (let i = steps; i > 0; i--) {
      this.pose.slerp(q, 1 / i);
      this.origin.lerp(p, 1 / i);
      this.advance(this.temp.copy(force).applyQuaternion(this.inverse.copy(this.pose).invert()));
      this.flight();
    }
    this.drawSurface(surface);
    this.drawStream(stream, splash);
  }
}

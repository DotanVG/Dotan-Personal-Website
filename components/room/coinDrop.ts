export const COIN_LIMIT = 555;
export const RADIUS = 0.016;
export const THICKNESS = 0.003;
export const MOUTH = { y: 0.244, z: 0.392 };

const STEP = 1 / 120;

type Coin = {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  tilt: number; spin: number; yaw: number;
  hits: number;
};

/** Cabinet-local metres. Independent from room rigid bodies, including their reset impulses. */
export class CoinDrop {
  readonly coins: Coin[] = [];
  readonly active = new Set<number>();
  private readonly pile = new Map<number, number>();
  private seed = 247;
  private requested = 0;
  private credit = 0;
  private elapsed = 0;
  pressTime = 0;

  get pending() { return this.requested - this.coins.length; }

  press() {
    this.pressTime = 0.16;
    const amount = this.requested < 2 ? 1 : COIN_LIMIT - this.requested;
    this.requested += amount;
    return amount;
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private emit(reduced: boolean, onFirstEmission?: (y: number, z: number, press: number) => void) {
    const i = this.coins.length;
    const direction = i < 2 ? (i ? 0.45 : -0.45) : this.random() * 2 - 1;
    this.active.add(i);
    this.coins.push({
      x: direction * 0.04, y: MOUTH.y, z: MOUTH.z,
      vx: direction * (0.46 + this.random() * 0.32), vy: -0.14, vz: 0.14 + this.random() * (reduced ? 1 : 0.64),
      tilt: this.random() * 0.5, spin: reduced ? 1 : 12 + this.random() * 26,
      yaw: this.random() * Math.PI * 2, hits: 0,
    });
    if (i === 0 && onFirstEmission) {
      const coin = this.coins[i];
      onFirstEmission(coin.y, coin.z, this.pressTime);
    }
  }

  // One height per coin-width cell, not pairwise mesh collisions. Adjacent edges
  // can intersect and discs in flight pass each other. Sleep on the final contact.
  private integrate(c: Coin, reduced: boolean) {
    c.vy -= 9.81 * STEP;
    c.x += c.vx * STEP;
    c.y += c.vy * STEP;
    c.z += c.vz * STEP;
    c.tilt += c.spin * STEP;
    if (c.z < 0.32) {
      c.z = 0.32;
      c.vz = Math.abs(c.vz) * 0.25;
    }
    const cell = Math.round(c.x / (2 * RADIUS)) + 100 * Math.round(c.z / (2 * RADIUS));
    const height = this.pile.get(cell) ?? 0;
    const bottom = height + THICKNESS / 2;
    if (c.y > bottom + Math.abs(Math.sin(c.tilt)) * RADIUS || c.vy >= 0) return false;
    c.hits++;
    if (reduced || c.hits >= 3 || c.vy > -0.32) {
      c.tilt = 0;
      c.vx = c.vy = c.vz = c.spin = 0;
      c.y = bottom + this.random() * 0.0004;
      this.pile.set(cell, c.y + THICKNESS / 2);
      return true;
    }
    c.y = bottom + RADIUS;
    c.vy *= -0.31;
    c.vx *= 0.57;
    c.vz = c.vz * 0.48 + (this.random() - 0.5) * 0.48;
    c.spin *= 0.46;
    return false;
  }

  /** Use bounded catch-up for slow visible pours; keep isolated drops and resumes conservative. */
  advance(dt: number, reduced: boolean, dirty: (index: number) => void, onFirstEmission?: (y: number, z: number, press: number) => void, resumed = false) {
    if (!Number.isFinite(dt) || dt <= 0) return 0;
    const visibleBulkPour = this.requested === COIN_LIMIT && this.coins.length >= 2 && !reduced && !resumed && dt < 2;
    // Never integrate more than 30 of the same 120Hz steps in one frame.
    this.elapsed += Math.min(dt, visibleBulkPour ? 0.25 : 0.1);
    let impacts = 0;
    while (this.elapsed >= STEP) {
      this.elapsed -= STEP;
      this.pressTime = Math.max(0, this.pressTime - STEP);
      if (this.pending) {
        this.credit += STEP * (reduced ? 360 : 170);
        while (this.credit >= 1 && this.pending) {
          this.emit(reduced, onFirstEmission);
          this.credit--;
        }
        if (!this.pending) this.credit = 0;
      }
      for (const i of this.active) {
        const c = this.coins[i];
        const first = c.hits === 0;
        if (this.integrate(c, reduced)) {
          this.active.delete(i);
          dirty(i);
        }
        if (first && c.hits) impacts++;
      }
    }
    for (const i of this.active) dirty(i);
    return impacts;
  }
}

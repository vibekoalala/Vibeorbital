import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { WorldState } from '../sim/types';

interface StarDot {
  x: number;
  y: number;
  size: number;
  alpha: number;
}

export class SceneRenderer {
  public readonly root = new Container();
  private readonly starfield = new Graphics();
  private readonly orbitsLayer = new Graphics();
  private readonly shadowsLayer = new Graphics();
  private readonly bodiesLayer = new Graphics();
  private readonly stationsLayer = new Graphics();
  private readonly shipLayer = new Graphics();
  private readonly labelsLayer = new Container();

  private readonly bodyLabels = new Map<string, Text>();
  private readonly stationLabels = new Map<string, Text>();
  private stars: StarDot[] = [];

  constructor() {
    this.root.addChild(
      this.starfield,
      this.orbitsLayer,
      this.shadowsLayer,
      this.bodiesLayer,
      this.stationsLayer,
      this.shipLayer,
      this.labelsLayer
    );

    // Subtle deterministic background starfield in world coordinates
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 420; i++) {
      this.stars.push({
        x: (rand() - 0.5) * 7600,
        y: (rand() - 0.5) * 7600,
        size: rand() < 0.8 ? 1.2 : 2.1,
        alpha: 0.14 + rand() * 0.34,
      });
    }
    this.drawStarfield();
  }

  private drawStarfield(): void {
    this.starfield.clear();
    for (const s of this.stars) {
      this.starfield.circle(s.x, s.y, s.size).fill({ color: 0xd9e8f8, alpha: s.alpha });
    }
  }

  private getOrCreateLabel(map: Map<string, Text>, id: string, text: string, color: number, size: number): Text {
    let label = map.get(id);
    if (!label) {
      label = new Text({
        text,
        style: new TextStyle({
          fontFamily: 'IBM Plex Mono, ui-monospace, monospace',
          fontSize: size,
          fill: color,
          fontWeight: '500',
          letterSpacing: 0.5,
        }),
      });
      label.anchor.set(0.5, 0);
      this.labelsLayer.addChild(label);
      map.set(id, label);
    }
    return label;
  }

  public render(world: WorldState, zoom: number): void {
    const invZoom = 1 / Math.max(zoom, 0.08);
    const bodyMap = new Map(world.bodies.map((b) => [b.def.id, b]));

    // 1. Orbits
    this.orbitsLayer.clear();
    for (const b of world.bodies) {
      if (!b.def.parentId || b.def.orbitRadius === 0) continue;
      const parent = bodyMap.get(b.def.parentId);
      if (!parent) continue;
      const alpha = b.def.kind === 'planet' ? 0.2 : 0.16;
      this.orbitsLayer
        .circle(parent.x, parent.y, b.def.orbitRadius)
        .stroke({ width: Math.max(1, 1.1 * invZoom), color: b.def.kind === 'planet' ? 0x6f92b5 : 0x7a8f9e, alpha });
    }

    // Subtle Lagrange anchor ring/line
    for (const st of world.stations) {
      if (st.def.kind === 'lagrange') {
        const parent = bodyMap.get(st.def.parentId);
        if (parent) {
          this.orbitsLayer
            .moveTo(0, 0)
            .lineTo(parent.x, parent.y)
            .lineTo(st.x, st.y)
            .closePath()
            .stroke({ width: Math.max(0.8, 0.8 * invZoom), color: 0xb996cf, alpha: 0.12 });
        }
      }
    }

    // 2. Shadow cones cast by planets & moons away from the star at (0, 0)
    this.shadowsLayer.clear();
    for (const b of world.bodies) {
      if (b.def.kind === 'star') continue;
      const dist = Math.hypot(b.x, b.y);
      if (dist < 1) continue;
      const ux = b.x / dist;
      const uy = b.y / dist;
      const px = -uy;
      const py = ux;

      const coneLen = b.def.kind === 'planet' ? 680 : 210;
      const spread = b.def.radius + coneLen * 0.06;

      this.shadowsLayer
        .moveTo(b.x + px * b.def.radius, b.y + py * b.def.radius)
        .lineTo(b.x + ux * coneLen + px * spread, b.y + uy * coneLen + py * spread)
        .lineTo(b.x + ux * coneLen - px * spread, b.y + uy * coneLen - py * spread)
        .lineTo(b.x - px * b.def.radius, b.y - py * b.def.radius)
        .closePath()
        .fill({ color: 0x020408, alpha: 0.56 });

      // Crisp edge ticks to make shadow boundary immediately readable
      this.shadowsLayer
        .moveTo(b.x + px * b.def.radius, b.y + py * b.def.radius)
        .lineTo(b.x + ux * coneLen + px * spread, b.y + uy * coneLen + py * spread)
        .stroke({ width: Math.max(0.7, 0.8 * invZoom), color: 0x3b506b, alpha: 0.25 });
      this.shadowsLayer
        .moveTo(b.x - px * b.def.radius, b.y - py * b.def.radius)
        .lineTo(b.x + ux * coneLen - px * spread, b.y + uy * coneLen - py * spread)
        .stroke({ width: Math.max(0.7, 0.8 * invZoom), color: 0x3b506b, alpha: 0.25 });
    }

    // 3. Celestial bodies
    this.bodiesLayer.clear();
    for (const b of world.bodies) {
      if (b.def.kind === 'star') {
        // Layered solar halo
        this.bodiesLayer.circle(b.x, b.y, b.def.radius * 3.1).fill({ color: 0xffa63d, alpha: 0.045 });
        this.bodiesLayer.circle(b.x, b.y, b.def.radius * 2.1).fill({ color: 0xffb84d, alpha: 0.08 });
        this.bodiesLayer.circle(b.x, b.y, b.def.radius * 1.45).fill({ color: 0xffcc6e, alpha: 0.14 });
        this.bodiesLayer.circle(b.x, b.y, b.def.radius).fill({ color: b.def.color });
        this.bodiesLayer.circle(b.x, b.y, b.def.radius * 0.72).fill({ color: 0xfff0c2, alpha: 0.65 });
      } else {
        // Subtle gravity-well hint ring (low-orbit corridor)
        this.bodiesLayer
          .circle(b.x, b.y, b.def.radius * 2.15)
          .stroke({ width: Math.max(0.7, 0.8 * invZoom), color: b.def.accentColor, alpha: 0.13 });

        this.bodiesLayer.circle(b.x, b.y, b.def.radius).fill({ color: b.def.color });

        // Simple night-side crescent shading oriented away from star
        const dist = Math.hypot(b.x, b.y) || 1;
        const ux = b.x / dist;
        const uy = b.y / dist;
        const nx = -ux * b.def.radius * 0.34;
        const ny = -uy * b.def.radius * 0.34;
        this.bodiesLayer.circle(b.x + nx, b.y + ny, b.def.radius * 0.76).fill({
          color: b.def.accentColor,
          alpha: 0.28,
        });
        this.bodiesLayer
          .circle(b.x, b.y, b.def.radius)
          .stroke({ width: Math.max(1, 1.3 * invZoom), color: b.def.accentColor, alpha: 0.45 });
      }

      const label = this.getOrCreateLabel(
        this.bodyLabels,
        b.def.id,
        b.def.name,
        b.def.kind === 'star' ? 0xf7cf86 : 0xb4c7db,
        11
      );
      label.scale.set(Math.min(1.6, Math.max(0.65, invZoom)));
      label.x = b.x;
      label.y = b.y + b.def.radius + 8 * Math.min(1.5, invZoom);
      label.alpha = b.def.kind === 'moon' && zoom < 0.28 ? 0.35 : 0.82;
    }

    // 4. Stations / Beacons
    this.stationsLayer.clear();
    for (const st of world.stations) {
      const isSelected = st.def.id === world.selectedTargetId;
      const isDocked = world.ship.status === 'docked' && world.ship.dockedStationId === st.def.id;

      // Docking zone circle
      this.stationsLayer
        .circle(st.x, st.y, st.def.dockRadius)
        .stroke({
          width: Math.max(1, (isSelected ? 1.8 : 1.1) * invZoom),
          color: isDocked ? 0x58d69c : st.def.color,
          alpha: isSelected ? 0.65 : 0.28,
        });

      // Diamond station marker scaled slightly so it stays legible when zoomed out
      const r = Math.max(7, Math.min(28, 8.5 * Math.sqrt(invZoom)));
      this.stationsLayer
        .moveTo(st.x, st.y - r)
        .lineTo(st.x + r, st.y)
        .lineTo(st.x, st.y + r)
        .lineTo(st.x - r, st.y)
        .closePath()
        .fill({ color: 0x0b121c, alpha: 0.92 })
        .stroke({ width: Math.max(1.2, 1.8 * invZoom), color: st.def.color, alpha: 0.95 });

      if (isSelected) {
        const outer = r + 7 * Math.min(1.6, invZoom);
        this.stationsLayer
          .circle(st.x, st.y, outer)
          .stroke({ width: Math.max(1, 1.3 * invZoom), color: 0x57c7e8, alpha: 0.72 });
      }

      const label = this.getOrCreateLabel(
        this.stationLabels,
        st.def.id,
        zoom < 0.34 ? st.def.shortLabel : st.def.name,
        isSelected ? 0x7fdff5 : st.def.color,
        10
      );
      label.text = zoom < 0.34 ? st.def.shortLabel : st.def.name;
      label.scale.set(Math.min(1.5, Math.max(0.65, invZoom)));
      label.x = st.x;
      label.y = st.y - r - 18 * Math.min(1.5, invZoom);
      label.alpha = isSelected ? 0.98 : 0.76;
    }

    // 5. Player Ship
    this.shipLayer.clear();
    const { ship } = world;
    const shipScale = Math.max(1, Math.min(2.6, Math.pow(invZoom, 0.55)));
    const cos = Math.cos(ship.angle);
    const sin = Math.sin(ship.angle);
    const toWorld = (lx: number, ly: number) => ({
      x: ship.x + (lx * cos - ly * sin) * shipScale,
      y: ship.y + (lx * sin + ly * cos) * shipScale,
    });

    if (ship.status !== 'crashed') {
      // Thruster plume
      if (ship.thrusting > 0.05) {
        const plumeLen = 13 + ship.thrusting * 14 + Math.random() * 5;
        const p1 = toWorld(-9, -4.5);
        const p2 = toWorld(-9 - plumeLen, 0);
        const p3 = toWorld(-9, 4.5);
        this.shipLayer
          .moveTo(p1.x, p1.y)
          .lineTo(p2.x, p2.y)
          .lineTo(p3.x, p3.y)
          .closePath()
          .fill({ color: 0xf7b955, alpha: 0.88 });
      } else if (ship.thrusting < -0.05) {
        // Retro plume
        const p1 = toWorld(12, -3);
        const p2 = toWorld(12 + 12, 0);
        const p3 = toWorld(12, 3);
        this.shipLayer
          .moveTo(p1.x, p1.y)
          .lineTo(p2.x, p2.y)
          .lineTo(p3.x, p3.y)
          .closePath()
          .fill({ color: 0x67d0f0, alpha: 0.78 });
      }

      // Hull triangle
      const nose = toWorld(13, 0);
      const wingL = toWorld(-9, -7.5);
      const tail = toWorld(-5.5, 0);
      const wingR = toWorld(-9, 7.5);
      this.shipLayer
        .moveTo(nose.x, nose.y)
        .lineTo(wingL.x, wingL.y)
        .lineTo(tail.x, tail.y)
        .lineTo(wingR.x, wingR.y)
        .closePath()
        .fill({ color: ship.status === 'docked' ? 0x58d69c : 0xeef5fc })
        .stroke({ width: Math.max(1, 1.3 * invZoom), color: 0x0b111b, alpha: 0.9 });
    } else {
      // Simple crash marker
      const r = 14 * shipScale;
      this.shipLayer
        .circle(ship.x, ship.y, r)
        .stroke({ width: 2 * invZoom, color: 0xf06e64, alpha: 0.85 });
      this.shipLayer
        .moveTo(ship.x - r * 0.6, ship.y - r * 0.6)
        .lineTo(ship.x + r * 0.6, ship.y + r * 0.6)
        .moveTo(ship.x + r * 0.6, ship.y - r * 0.6)
        .lineTo(ship.x - r * 0.6, ship.y + r * 0.6)
        .stroke({ width: 2 * invZoom, color: 0xf06e64, alpha: 0.95 });
    }
  }
}

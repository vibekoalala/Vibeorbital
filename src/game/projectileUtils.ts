import type { Projectile } from './types';
import { WEAPON_BALANCE } from './weaponConfig';

export const MAX_PROJECTILES = WEAPON_BALANCE.projectiles.maxActive;

export function enforceProjectileCap(projectiles: Projectile[]): void {
  if (projectiles.length > MAX_PROJECTILES) {
    projectiles.splice(0, projectiles.length - MAX_PROJECTILES);
  }
}

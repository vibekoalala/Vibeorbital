export type VisualEffectKind =
  | 'merge'
  | 'solar_impact'
  | 'supernova'
  | 'vaporize'
  | 'accretion'
  | 'spawn'
  | 'hit'
  | 'enemy_explode'
  | 'pickup'
  | 'dock'
  | 'shield_hit'
  | 'bullet_impact'
  | 'emp_nova'
  | 'warp_flash'
  | 'singularity'
  | 'slingshot'
  | 'asteroid_break';

export interface VisualEffectEvent {
  kind: VisualEffectKind;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: number;
  secondaryColor?: number;
  duration: number;
}

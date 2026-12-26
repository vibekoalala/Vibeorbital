import type { AudioSink } from '../core/audio';
import type { Rng } from '../core/context';
import type { VisualEffectEvent } from '../core/effects';
import { clearTrail } from '../simulation/body';
import { isStationInContractTargetSystem } from './contracts';
import { pushAlert } from './feedback';
import { discoverSystem } from './progression';
import type { GameState, HyperdriveTarget, Station } from './types';

function distBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function getHyperdriveJumpCost(state: GameState): number {
  return state.player.upgrades.reactor >= 3 ? 0 : 15;
}

export function getHyperdriveTargets(
  state: GameState,
  currentStation: Station,
): HyperdriveTarget[] {
  const isDifferentSystem = (s: Station): boolean =>
    s.id !== currentStation.id &&
    (!currentStation.systemName || s.systemName !== currentStation.systemName);

  const distOf = (s: Station): number =>
    distBetween(s.position.x, s.position.y, currentStation.position.x, currentStation.position.y);

  const blockedReasonFor = (s: Station): string | null =>
    isStationInContractTargetSystem(s, state.activeContract)
      ? 'Système cible de mission — sautez vers un relais voisin'
      : null;

  const addedIds = new Set<string>();
  const targets: HyperdriveTarget[] = [];

  const otherSystemStations = state.stations.filter(isDifferentSystem);

  // Collect recommended relays from both the active contract and offered contracts at this station
  const missionRelayByStationId = new Map<string, string>();
  if (state.activeContract?.recommendedRelayStationId) {
    missionRelayByStationId.set(
      state.activeContract.recommendedRelayStationId,
      state.activeContract.targetSystemName ??
        state.activeContract.targetBodyName ??
        state.activeContract.targetStationName ??
        '',
    );
  }
  for (let i = 0; i < currentStation.contracts.length; i++) {
    const c = currentStation.contracts[i];
    if (c.recommendedRelayStationId && !missionRelayByStationId.has(c.recommendedRelayStationId)) {
      missionRelayByStationId.set(
        c.recommendedRelayStationId,
        c.targetSystemName ?? c.targetBodyName ?? c.targetStationName ?? '',
      );
    }
  }

  // 1. Discovered stations outside the current station's system
  for (let i = 0; i < otherSystemStations.length; i++) {
    const s = otherSystemStations[i];
    if (!s.discovered) continue;
    const blockedReason = blockedReasonFor(s);
    const relayForSystem = !blockedReason ? missionRelayByStationId.get(s.id) : undefined;
    addedIds.add(s.id);
    targets.push({
      station: s,
      distance: distOf(s),
      kind: relayForSystem !== undefined ? 'mission_relay' : 'discovered',
      blockedReason,
      ...(relayForSystem ? { relayForSystem } : {}),
    });
  }

  // 2. Recommended mission relays (neighboring systems, never the active contract's exact target system)
  for (const [recRelayId, relayForSystem] of missionRelayByStationId.entries()) {
    if (addedIds.has(recRelayId)) continue;
    const recRelay = otherSystemStations.find((s) => s.id === recRelayId);
    if (recRelay && !isStationInContractTargetSystem(recRelay, state.activeContract)) {
      addedIds.add(recRelay.id);
      targets.push({
        station: recRelay,
        distance: distOf(recRelay),
        kind: 'mission_relay',
        blockedReason: null,
        ...(relayForSystem ? { relayForSystem } : {}),
      });
    }
  }

  // 3. Generic undiscovered long-range relay outside current system (prefer >= 5 000 u away)
  const undiscovered = otherSystemStations.filter((s) => !s.discovered && !addedIds.has(s.id));
  const unblockedUndiscovered = undiscovered.filter(
    (s) => !isStationInContractTargetSystem(s, state.activeContract),
  );
  const relayCandidates = unblockedUndiscovered.length > 0 ? unblockedUndiscovered : undiscovered;
  if (relayCandidates.length > 0) {
    const farCandidates = relayCandidates.filter((s) => distOf(s) >= 5_000);
    let chosen: Station;
    if (farCandidates.length > 0) {
      farCandidates.sort((a, b) => distOf(a) - distOf(b));
      chosen = farCandidates[0];
    } else {
      relayCandidates.sort((a, b) => distOf(b) - distOf(a));
      chosen = relayCandidates[0];
    }
    addedIds.add(chosen.id);
    targets.push({
      station: chosen,
      distance: distOf(chosen),
      kind: 'relay',
      blockedReason: blockedReasonFor(chosen),
    });
  }

  targets.sort((a, b) => a.distance - b.distance);
  return targets;
}

export function executeHyperdriveJump(
  state: GameState,
  targetStation: Station,
  effects: VisualEffectEvent[],
  sound: AudioSink,
  rng: Rng = Math.random,
): boolean {
  if (isStationInContractTargetSystem(targetStation, state.activeContract)) {
    pushAlert(
      state,
      'Hyperdrive bloqué : saut direct interdit dans le système cible de la mission. Utilisez un relais voisin.',
      'warning',
      4.2,
    );
    return false;
  }

  const cost = getHyperdriveJumpCost(state);
  if (state.player.debris < cost) {
    pushAlert(state, `Hyperdrive : ${cost} ◆ requis.`, 'warning', 3.0);
    return false;
  }

  const originX = state.player.position.x;
  const originY = state.player.position.y;
  state.player.debris -= cost;
  state.player.dockedStationId = null;
  state.player.dockedState = null;
  state.shopOpen = false;

  const angle = rng() * Math.PI * 2;
  const destX = targetStation.position.x + Math.cos(angle) * 110;
  const destY = targetStation.position.y + Math.sin(angle) * 110;
  state.player.prevPosition.x = destX;
  state.player.prevPosition.y = destY;
  state.player.position.x = destX;
  state.player.position.y = destY;
  state.player.velocity.x = targetStation.velocity.x;
  state.player.velocity.y = targetStation.velocity.y;
  clearTrail(state.player.trail);
  targetStation.discovered = true;
  discoverSystem(state, targetStation.systemName, destX, destY, sound, rng);

  effects.push(
    {
      kind: 'warp_flash',
      x: originX,
      y: originY,
      radius: 10,
      maxRadius: 95,
      color: 0x56cfe1,
      secondaryColor: 0xffffff,
      duration: 0.55,
    },
    {
      kind: 'warp_flash',
      x: destX,
      y: destY,
      radius: 12,
      maxRadius: 120,
      color: 0xc77dff,
      secondaryColor: 0xffffff,
      duration: 0.7,
    },
  );
  state.pendingShake = Math.max(state.pendingShake, 12);
  pushAlert(
    state,
    `Saut Hyperdrive vers ${targetStation.name}${cost > 0 ? ` (-${cost} ◆)` : ' (gratuit)'}`,
    'success',
    3.6,
  );
  sound.playWarp();
  return true;
}

import type { GameState } from './types';

export const MAX_FLOATING_TEXTS = 24;

export function pushAlert(
  state: GameState,
  message: string,
  tone: 'info' | 'warning' | 'danger' | 'success',
  duration = 4.2,
): void {
  state.alerts.push({
    id: state.nextAlertId++,
    message,
    tone,
    age: 0,
    duration,
  });
  if (state.alerts.length > 5) {
    state.alerts.shift();
  }
}

export function pushFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  duration = 1.25,
): void {
  state.floatingTexts.push({
    id: state.nextFloatingTextId++,
    x,
    y,
    vy: -28,
    text,
    color,
    age: 0,
    duration,
  });
  if (state.floatingTexts.length > MAX_FLOATING_TEXTS) {
    state.floatingTexts.splice(0, state.floatingTexts.length - MAX_FLOATING_TEXTS);
  }
}

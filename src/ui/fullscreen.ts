export interface FullscreenElementLike {
  requestFullscreen?: () => Promise<void> | void;
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export interface FullscreenDocumentLike {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  documentElement?: FullscreenElementLike | null;
  exitFullscreen?: () => Promise<void> | void;
  webkitExitFullscreen?: () => Promise<void> | void;
}

export function isFullscreenSupported(
  doc: FullscreenDocumentLike | undefined = typeof document !== 'undefined'
    ? (document as unknown as FullscreenDocumentLike)
    : undefined,
): boolean {
  if (!doc) return false;
  const enabled = Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
  const el = doc.documentElement;
  if (!enabled || !el) return false;
  return (
    typeof el.requestFullscreen === 'function' ||
    typeof el.webkitRequestFullscreen === 'function'
  );
}

export function isFullscreenActive(
  doc: FullscreenDocumentLike | undefined = typeof document !== 'undefined'
    ? (document as unknown as FullscreenDocumentLike)
    : undefined,
): boolean {
  if (!doc) return false;
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

export async function toggleFullscreen(
  doc: FullscreenDocumentLike | undefined = typeof document !== 'undefined'
    ? (document as unknown as FullscreenDocumentLike)
    : undefined,
  orientation?: { lock?: (o: string) => Promise<void> | void },
): Promise<boolean> {
  if (!isFullscreenSupported(doc) || !doc) return false;

  if (isFullscreenActive(doc)) {
    try {
      if (typeof doc.exitFullscreen === 'function') {
        await doc.exitFullscreen();
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore exit rejections from browser policies.
    }
    return false;
  }

  const el = doc.documentElement;
  if (!el) return false;
  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen();
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
    }
  } catch {
    return isFullscreenActive(doc);
  }

  try {
    const orient =
      orientation ??
      (typeof screen !== 'undefined'
        ? (screen.orientation as { lock?: (o: string) => Promise<void> | void } | undefined)
        : undefined);
    await orient?.lock?.('landscape');
  } catch {
    // Orientation lock is optional and unsupported on many browsers.
  }

  return isFullscreenActive(doc);
}

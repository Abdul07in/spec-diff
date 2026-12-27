export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Returns normalized scroll progress through the viewport:
 * 0.0 when element top touches bottom of viewport,
 * 0.5 when element center aligns with viewport center,
 * 1.0 when element bottom leaves top of viewport.
 */
export function computeElementProgress(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
): number {
  const safeViewport = Math.max(1, viewportHeight);
  const safeHeight = Math.max(0, rectHeight);
  const totalDistance = safeViewport + safeHeight;
  const traveled = safeViewport - rectTop;
  return clamp(traveled / totalDistance, 0, 1);
}

/**
 * Centered parallax offset in pixels:
 * Returns 0 when progress is 0.5 (element centered in viewport),
 * -speedPx at entry (0) and +speedPx at exit (1).
 */
export function computeParallaxOffset(progress: number, speedPx: number): number {
  const p = clamp(progress, 0, 1);
  return Math.round(((p - 0.5) * 2 * speedPx) * 100) / 100 || 0;
}

export interface HeroParallaxFrame {
  bgY: number;
  stageY: number;
  badgeLeftY: number;
  badgeRightY: number;
  stageScale: number;
  scrollProgress: number;
}

/**
 * Computes clamped compositor-only parallax transforms for the hero section.
 * Designed to avoid runaway movement or jarring exits at any scroll depth.
 */
export function computeHeroParallax(
  scrollY: number,
  viewportHeight: number,
): HeroParallaxFrame {
  const safeVh = Math.max(400, viewportHeight);
  const progress = clamp(scrollY / safeVh, 0, 1.25);

  return {
    bgY: Math.round(progress * 92 * 100) / 100 || 0,
    stageY: Math.round(progress * -44 * 100) / 100 || 0,
    badgeLeftY: Math.round(progress * -78 * 100) / 100 || 0,
    badgeRightY: Math.round(progress * 54 * 100) / 100 || 0,
    stageScale: Math.round((1 - Math.min(progress, 1) * 0.035) * 10000) / 10000,
    scrollProgress: Math.round(clamp(progress, 0, 1) * 1000) / 1000,
  };
}

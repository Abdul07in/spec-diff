'use client';

import { useEffect, useRef } from 'react';
import {
  computeElementProgress,
  computeHeroParallax,
  computeParallaxOffset,
} from '@/src/utils/parallaxMath';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Direct-DOM rAF scroll controller for zero-re-render 60fps parallax.
 * Elements declare `data-parallax-speed="<px>"` inside the container,
 * or hero layers declare `data-hero-layer="bg|stage|left|right|progress"`.
 */
export function useLandingParallax() {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const resetAll = () => {
      const heroEls = root.querySelectorAll<HTMLElement>('[data-hero-layer]');
      heroEls.forEach((el) => {
        el.style.transform = '';
      });
      const parallaxEls = root.querySelectorAll<HTMLElement>('[data-parallax-speed]');
      parallaxEls.forEach((el) => {
        el.style.transform = '';
      });
    };

    if (prefersReducedMotion()) {
      resetAll();
      return;
    }

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const vh = window.innerHeight || 900;

      // 1. Hero multi-layer counter-drift parallax
      const hero = computeHeroParallax(scrollY, vh);
      root.querySelectorAll<HTMLElement>('[data-hero-layer]').forEach((el) => {
        const layer = el.dataset.heroLayer;
        if (layer === 'bg') {
          el.style.transform = `translate3d(0, ${hero.bgY}px, 0) scale(1.06)`;
        } else if (layer === 'stage') {
          el.style.transform = `translate3d(0, ${hero.stageY}px, 0) scale(${hero.stageScale})`;
        } else if (layer === 'left') {
          el.style.transform = `translate3d(0, ${hero.badgeLeftY}px, 0)`;
        } else if (layer === 'right') {
          el.style.transform = `translate3d(0, ${hero.badgeRightY}px, 0)`;
        } else if (layer === 'progress') {
          const docH = Math.max(1, document.documentElement.scrollHeight - vh);
          const overall = Math.min(1, Math.max(0, scrollY / docH));
          el.style.transform = `scaleX(${overall})`;
        }
      });

      // 2. Scroll-linked section layers (compositor translate3d only)
      root.querySelectorAll<HTMLElement>('[data-parallax-speed]').forEach((el) => {
        const anchor = el.closest<HTMLElement>('[data-parallax-anchor]') || el;
        const rect = anchor.getBoundingClientRect();
        if (rect.bottom < -160 || rect.top > vh + 160) return;
        const speed = Number(el.dataset.parallaxSpeed || 0);
        const progress = computeElementProgress(rect.top, rect.height, vh);
        const offset = computeParallaxOffset(progress, speed);
        const scale = el.dataset.parallaxScale || '1';
        el.style.transform = `translate3d(0, ${offset}px, 0) scale(${scale})`;
      });
    };

    const schedule = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotionChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        window.removeEventListener('scroll', schedule);
        resetAll();
      } else {
        window.addEventListener('scroll', schedule, { passive: true });
        schedule();
      }
    };
    motionMq.addEventListener?.('change', handleMotionChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      motionMq.removeEventListener?.('change', handleMotionChange);
    };
  }, []);

  return rootRef;
}

/**
 * Lightweight IntersectionObserver hook to fade/rise sections once as they enter.
 * Content remains visible in DOM immediately (zero latency); transform/opacity settle smoothly.
 */
export function useRevealOnScroll(containerRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (targets.length === 0) return;

    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.setAttribute('data-reveal', 'visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).setAttribute('data-reveal', 'visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -40px 0px' },
    );

    targets.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        el.setAttribute('data-reveal', 'visible');
      } else {
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, [containerRef]);
}

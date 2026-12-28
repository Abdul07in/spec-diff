import type { XRayInspectorTab, XRayStyleSection } from '@/src/types/xray';

export interface XRayViewportPreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const XRAY_VIEWPORT_PRESETS: XRayViewportPreset[] = [
  { id: '1280', label: '1280×800', width: 1280, height: 800 },
  { id: '1440', label: '1440×900', width: 1440, height: 900 },
  { id: '768', label: '768×1024', width: 768, height: 1024 },
  { id: '390', label: '390×844', width: 390, height: 844 },
];

export const XRAY_INSPECTOR_TABS: { id: XRayInspectorTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'html', label: 'HTML' },
  { id: 'styles', label: 'Styles' },
  { id: 'box-model', label: 'Box' },
  { id: 'dom-tree', label: 'DOM' },
  { id: 'layout', label: 'Layout' },
  { id: 'context', label: 'Context' },
];

export const XRAY_STYLE_SECTIONS: { id: XRayStyleSection; label: string }[] = [
  { id: 'computed', label: 'Computed' },
  { id: 'rules', label: 'Rules' },
  { id: 'inherited', label: 'Inherited' },
  { id: 'before', label: '::before' },
  { id: 'after', label: '::after' },
  { id: 'variables', label: 'Variables' },
];

export const XRAY_COMPARE_STYLE_SECTIONS: { id: XRayStyleSection; label: string }[] = [
  { id: 'computed', label: 'Computed' },
  { id: 'rules', label: 'Rules' },
  { id: 'inherited', label: 'Inherited' },
  { id: 'before', label: '::before' },
  { id: 'after', label: '::after' },
  { id: 'variables', label: 'Vars' },
];

export const XRAY_FORWARD_KEYS = new Set([
  'Enter',
  'Backspace',
  'Delete',
  'Tab',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  ' ',
]);

/**
 * Best-effort keepalive close request for ephemeral live browser sessions.
 */
export function closeLiveSessionBeacon(sessionId: string | null | undefined): void {
  if (!sessionId) return;
  fetch('/api/xray/live/action', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, action: 'close' }),
    keepalive: true,
  }).catch(() => {});
}

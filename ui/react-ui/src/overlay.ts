import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

const OVERLAY_Z_INDEX = 80;
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

let overlaySeed = 0;
let scrollLocks = 0;
let savedOverflow = '';

export function acquireOverlay(): number {
  if (typeof document === 'undefined' || !document.body) return 0;

  if (scrollLocks === 0) {
    overlaySeed = 0;
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }

  scrollLocks += 1;
  overlaySeed += 1;
  return OVERLAY_Z_INDEX + overlaySeed;
}

export function releaseOverlay(): void {
  if (typeof document === 'undefined' || !document.body || scrollLocks === 0) return;

  scrollLocks -= 1;
  if (scrollLocks === 0) {
    document.body.style.overflow = savedOverflow;
    savedOverflow = '';
    overlaySeed = 0;
  }
}

interface UseOverlayOptions {
  closeOnEsc: boolean;
  onEscape?: () => void;
}

function isHidden(element: HTMLElement, panel: HTMLElement) {
  let current: HTMLElement | null = element;

  while (current && current !== panel) {
    if (
      current.hasAttribute('hidden') ||
      current.hasAttribute('inert') ||
      current.getAttribute('aria-hidden') === 'true'
    ) {
      return true;
    }

    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const style = window.getComputedStyle(current);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.visibility === 'collapse'
      ) {
        return true;
      }
    }

    current = current.parentElement;
  }

  return false;
}

function isFocusable(element: HTMLElement | null, panel: HTMLElement, programmatic = false) {
  if (!element || element.matches(':disabled') || isHidden(element, panel)) return false;
  if (!programmatic && element.hasAttribute('tabindex') && element.tabIndex < 0) return false;
  return true;
}

function getFocusableElements(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) =>
    isFocusable(element, panel)
  );
}

function focusPanel(panel: HTMLElement) {
  const autofocus = panel.querySelector<HTMLElement>('[data-autofocus]');
  const target =
    autofocus && isFocusable(autofocus, panel, true)
      ? autofocus
      : (getFocusableElements(panel)[0] ?? panel);
  target.focus();
}

function trapFocus(event: KeyboardEvent<HTMLElement>, panel: HTMLElement) {
  const focusable = getFocusableElements(panel);

  if (focusable.length === 0) {
    event.preventDefault();
    panel.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;

  if (!panel.contains(active) || !focusable.includes(active as HTMLElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }

  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

export function useOverlay(
  open: boolean,
  panelRef: { current: HTMLElement | null },
  { closeOnEsc, onEscape }: UseOverlayOptions
) {
  const [zIndex, setZIndex] = useState(0);
  const closeOnEscRef = useRef(closeOnEsc);
  const onEscapeRef = useRef(onEscape);

  closeOnEscRef.current = closeOnEsc;
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!open) {
      setZIndex(0);
      return;
    }

    const panel = panelRef.current;
    if (!panel || typeof document === 'undefined') {
      setZIndex(0);
      return;
    }

    const active = document.activeElement;
    const trigger = active instanceof HTMLElement && active !== document.body ? active : null;

    setZIndex(acquireOverlay());
    focusPanel(panel);

    return () => {
      releaseOverlay();
      if (trigger && trigger.ownerDocument.contains(trigger)) trigger.focus();
    };
  }, [open, panelRef]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      if (!closeOnEscRef.current) return;
      event.preventDefault();
      onEscapeRef.current?.();
      return;
    }

    if (event.key === 'Tab') {
      event.stopPropagation();
      const panel = panelRef.current;
      if (panel) trapFocus(event, panel);
    }
  };

  return { zIndex, handleKeyDown };
}

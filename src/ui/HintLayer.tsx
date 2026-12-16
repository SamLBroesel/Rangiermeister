// Hinweise auf Touchgeräten. Mit Maus zeigt der Browser `title` beim Darüberfahren; Finger und
// Stift kennen kein Hover. Die Hinweisebene zeigt deshalb bei langem Drücken (holdMs) auf einem
// Element mit `title`, `data-hint` oder SVG-<title> denselben Text als Blase. Der Klick nach dem
// Halten wird verschluckt, damit dabei nichts ausgelöst wird. Bereiche mit eigenem langem Drücken
// (Ziehen im Aufstellplan) sind mit `data-hint-ignore` ausgenommen.
// InfoHint: kleines ⓘ, das denselben Hinweis per Antippen oder Klick zeigt (für wichtige Texte).
import { useEffect, useState, type MouseEvent } from 'react';

const holdMs = 500;
const moveTolerancePx = 10;
const showEvent = 'rangiermeister:hint';

interface HintState {
  text: string;
  x: number;
  y: number;
}

/** Hinweistext eines Elements oder seiner Vorfahren (title, data-hint, SVG-<title>). */
export function hintTextOf(start: Element | null): string | null {
  for (let node: Element | null = start; node; node = node.parentElement) {
    if (node.closest('[data-hint-ignore]')) return null;
    const text = node.getAttribute('data-hint') ?? node.getAttribute('title');
    if (text) return text;
    if (node instanceof SVGElement) {
      const title = Array.from(node.children).find((child) => child.tagName === 'title');
      if (title?.textContent) return title.textContent;
    }
  }
  return null;
}

/** Hinweis an einer Bildschirmstelle zeigen (z. B. aus InfoHint). */
export function showHint(text: string, x: number, y: number) {
  window.dispatchEvent(new CustomEvent<HintState>(showEvent, { detail: { text, x, y } }));
}

export function HintLayer() {
  const [hint, setHint] = useState<HintState | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    let start: { x: number; y: number } | null = null;
    let swallowClick = false;
    const cancel = () => {
      window.clearTimeout(timer);
      timer = undefined;
      start = null;
    };
    const down = (event: PointerEvent) => {
      setHint(null);
      cancel();
      if (event.pointerType === 'mouse') return;
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const text = hintTextOf(target);
      if (!text) return;
      start = { x: event.clientX, y: event.clientY };
      const { clientX, clientY } = event;
      timer = window.setTimeout(() => {
        timer = undefined;
        swallowClick = true;
        navigator.vibrate?.(10);
        setHint({ text, x: clientX, y: clientY });
      }, holdMs);
    };
    const move = (event: PointerEvent) => {
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > moveTolerancePx)
        cancel();
    };
    const up = () => {
      if (timer !== undefined) cancel();
      // Klick nach dem Halten erst nach dem Loslassen verschlucken, danach nicht mehr.
      window.setTimeout(() => (swallowClick = false), 400);
    };
    const click = (event: Event) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const contextMenu = (event: Event) => {
      if (swallowClick) event.preventDefault();
    };
    const close = () => setHint(null);
    const show = (event: Event) => setHint((event as CustomEvent<HintState>).detail);
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    window.addEventListener('click', click, true);
    window.addEventListener('contextmenu', contextMenu, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key);
    window.addEventListener(showEvent, show);
    return () => {
      cancel();
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
      window.removeEventListener('click', click, true);
      window.removeEventListener('contextmenu', contextMenu, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', key);
      window.removeEventListener(showEvent, show);
    };
  }, []);

  if (!hint) return null;
  // Über dem Finger, waagerecht im Bildschirm gehalten.
  const width = Math.min(320, window.innerWidth - 16);
  const left = Math.max(8, Math.min(hint.x - width / 2, window.innerWidth - width - 8));
  const below = hint.y < 120;
  return (
    <div
      className={`hint-bubble${below ? ' is-below' : ''}`}
      role="tooltip"
      aria-live="polite"
      style={{
        left,
        width,
        ...(below ? { top: hint.y + 28 } : { bottom: window.innerHeight - hint.y + 28 }),
      }}
    >
      {hint.text}
    </div>
  );
}

/** Kleines ⓘ: zeigt den Hinweis per Antippen/Klick; mit Maus zusätzlich als title. */
export function InfoHint({ text, label = 'Hinweis' }: { text: string; label?: string }) {
  const open = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    showHint(text, rect.left + rect.width / 2, rect.top);
  };
  return (
    <button
      type="button"
      className="info-hint"
      aria-label={`${label}: ${text}`}
      title={text}
      data-hint-ignore=""
      onClick={open}
    >
      i
    </button>
  );
}

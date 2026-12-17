import { useEffect, useState } from 'react';

/**
 * Space an element has from its top-left corner to the bottom of the browser window (height) and its own width,
 * kept up to date on window resize and layout changes. Used to fit the phone frame on laptop screens.
 * Returns [ref, { width, height }]: put `ref` on the element (a callback ref, so elements rendered later are measured).
 */
export function useAvailableSize({ bottomMargin = 12 } = {}) {
  const [el, setEl] = useState(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el) return undefined;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = el.getBoundingClientRect();
        const top = box.top + window.scrollY;
        const next = { width: Math.round(el.clientWidth), height: Math.max(0, Math.round(window.innerHeight - top - bottomMargin)) };
        setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
      });
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (observer) {
      observer.observe(el);
      observer.observe(document.body);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
      if (observer) observer.disconnect();
    };
  }, [el, bottomMargin]);
  return [setEl, size];
}

/**
 * Phone frame that fits the available space (Preview "Fit").
 * Keeps the text readable (at most 85% size, at least 55%) and shortens the phone instead: the screen content scrolls
 * inside the phone. Returns { scale, visibleHeight } where visibleHeight is in device (logical) pixels.
 */
export function fitPhone({ deviceWidth, deviceHeight, availableWidth, availableHeight, maxScale = 0.85, minScale = 0.55, minHeight = 480 }) {
  if (!availableWidth || !availableHeight) return { scale: Math.min(maxScale, 620 / deviceWidth, 740 / deviceHeight), visibleHeight: deviceHeight };
  const border = 16; // device frame border, both sides
  let scale = Math.min(maxScale, (availableWidth - 8) / (deviceWidth + border));
  const visibleHeight = Math.min(deviceHeight, Math.max(minHeight, Math.floor(availableHeight / scale - border)));
  if ((visibleHeight + border) * scale > availableHeight) scale = availableHeight / (visibleHeight + border);
  scale = Math.max(minScale, Math.min(1, scale));
  return { scale: Math.round(scale * 1000) / 1000, visibleHeight };
}

/** Inner size of an element ({ width, height }), kept up to date. Returns [ref, size] like useAvailableSize. */
export function useElementSize() {
  const [el, setEl] = useState(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el) return undefined;
    const measure = () => {
      const next = { width: el.clientWidth, height: el.clientHeight };
      setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (observer) observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [el]);
  return [setEl, size];
}

/**
 * Screen Designer canvas: { zoom, bodyMinHeight } so the phone fills the canvas height and fits its width.
 * On short screens (laptops) the phone is drawn smaller (down to 80%); the design itself is not changed.
 */
export function fitCanvasPhone({ deviceWidth, canvasWidth, canvasHeight, headerHeight = 44, border = 12, padding = 20 }) {
  if (!canvasWidth || !canvasHeight) return { zoom: 1, bodyMinHeight: 560 };
  const byHeight = Math.max(0.8, Math.min(1, canvasHeight / 760));
  const byWidth = (canvasWidth - padding) / (deviceWidth + border);
  const zoom = Math.round(Math.max(0.5, Math.min(byHeight, byWidth, 1)) * 1000) / 1000;
  const bodyMinHeight = Math.max(320, Math.floor((canvasHeight - padding) / zoom - border - headerHeight));
  return { zoom, bodyMinHeight };
}

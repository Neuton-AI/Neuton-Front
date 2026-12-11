import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { RUNTIME_PALETTE } from '@/design/palette';

export const CANONICAL_ORIGIN = 'https://neuton.food';

export function canonicalUrl(pathname: string): string {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '/landing') {
    return `${CANONICAL_ORIGIN}/`;
  }
  return `${CANONICAL_ORIGIN}${normalized}`;
}

/** Keep the canvas and any platform-retained system UI in sync with the page. */
export function useAppChrome() {
  const { pathname } = useLocation();
  const capture = /^\/capture\/?$/.test(pathname);
  const canonicalHref = canonicalUrl(pathname);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const previousTheme = theme?.content;
    const previousCanonical = canonical?.getAttribute('href');
    const previousBackground = root.style.getPropertyValue('--app-background');
    const previousScheme = root.style.colorScheme;
    const color = capture
      ? RUNTIME_PALETTE.capture.hex
      : RUNTIME_PALETTE.canvas.hex;

    const apply = () => {
      if (theme) theme.content = color;
      if (canonical) canonical.setAttribute('href', canonicalHref);
      root.style.setProperty('--app-background', color);
      root.style.colorScheme = capture ? 'dark' : 'light';
    };
    apply();
    // Reapply the page hints when returning from the OS/browser's background state.
    window.addEventListener('pageshow', apply);
    document.addEventListener('visibilitychange', apply);
    return () => {
      window.removeEventListener('pageshow', apply);
      document.removeEventListener('visibilitychange', apply);
      if (theme && previousTheme !== undefined) theme.content = previousTheme;
      if (canonical && previousCanonical !== null && previousCanonical !== undefined) {
        canonical.setAttribute('href', previousCanonical);
      }
      if (previousBackground) root.style.setProperty('--app-background', previousBackground);
      else root.style.removeProperty('--app-background');
      root.style.colorScheme = previousScheme;
    };
  }, [canonicalHref, capture]);
}

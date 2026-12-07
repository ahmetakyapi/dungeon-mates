// [readable] The page's own faces for canvas text (next/font gives them hashed
// family names, published as CSS variables on <html>). Read once, cached.
let body: string | null = null;
let display: string | null = null;

function read(name: string): string {
  if (typeof document === 'undefined') return '';
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Nunito: labels, numbers, key caps. */
export function uiFont(): string {
  if (body === null) {
    const f = read('--font-body');
    if (typeof document !== 'undefined') body = `${f ? `${f}, ` : ''}system-ui, sans-serif`;
    else return 'system-ui, sans-serif';
  }
  return body;
}

/** Fredoka: big round headings and badges. */
export function uiDisplayFont(): string {
  if (display === null) {
    const f = read('--font-display');
    if (typeof document !== 'undefined') display = `${f ? `${f}, ` : ''}${uiFont()}`;
    else return 'system-ui, sans-serif';
  }
  return display;
}

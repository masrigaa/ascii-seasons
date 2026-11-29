/* Background swatches for the seasons page (left vertical menu).
 *
 * Two neutral options (White, Black) plus three pastels. The scenes switch
 * to dark glyph ink whenever the chosen background is light.
 *
 * Usage:
 *   const t = SEASON_THEMES[i];
 *   createAutumnLeaves(host, { background: t.bg });
 *   createSpring(host,      { background: t.bg });
 *   createSummer(host,       { background: t.bg });
 */
window.SEASON_THEMES = [
  { name: 'White',    bg: '#ffffff', light: true },
  { name: 'Black',    bg: '#080706', light: false },
  { name: 'Blush',    bg: '#f6dfe4', light: true },
  { name: 'Mint',     bg: '#ddefe3', light: true },
  { name: 'Lavender', bg: '#e8e2f5', light: true }
];

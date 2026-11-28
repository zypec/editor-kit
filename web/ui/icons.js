/**
 * The page's glyphs, drawn rather than typed. A character borrowed from a font is whatever the
 * reader's system happens to have for it, which is how a delete button ends up as an empty box on
 * somebody else's machine.
 */
const ICONS = {
  trash: '<path d="M3.2 5h11.6M7.6 5V3.7c0-.4.3-.7.7-.7h1.4c.4 0 .7.3.7.7V5"/>'
    + '<path d="M13.3 5v9.3c0 .4-.3.7-.7.7H5.4a.7.7 0 0 1-.7-.7V5"/><path d="M7.5 8v4M10.5 8v4"/>',
  plus: '<path d="M9 4.2v9.6M4.2 9h9.6"/>',
  tune: '<path d="M2.6 9h12.8"/><circle cx="10.8" cy="9" r="2.3"/><path d="M4.6 5.6v6.8M13.4 5.6v6.8"/>',
  pencil: '<path d="M11.9 3.4l2.7 2.7-8.3 8.3H3.6v-2.7z"/><path d="M10.3 5l2.7 2.7"/>',
  reset: '<path d="M14.6 9a5.6 5.6 0 1 1-1.7-4"/><path d="M14.8 2.6v3.6h-3.6"/>',
  grid: '<path d="M2.6 2.6h12.8v12.8H2.6z"/><path d="M2.6 6.9h12.8M2.6 11.1h12.8M6.9 2.6v12.8M11.1 2.6v12.8"/>',
  player: '<circle cx="9" cy="5.3" r="2.6"/><path d="M4 15.4v-1.7a5 5 0 0 1 10 0v1.7"/>',
  settings: '<path d="M2.6 6.2h12.8M2.6 11.8h12.8"/><circle cx="6.6" cy="6.2" r="1.9"/>'
    + '<circle cx="11.4" cy="11.8" r="1.9"/>',
  back: '<path d="M14 9H4"/><path d="m8 5-4 4 4 4"/>',
  onward: '<path d="M4 9h10"/><path d="m10 5 4 4-4 4"/>',
  away: '<path d="M5 13 13 5"/><path d="M6.5 5H13v6.5"/>',
  pause: '<path d="M6.8 4v10M11.2 4v10"/>',
  play: '<path d="M6 4.2 14 9l-8 4.8z"/>',
  left: '<path d="m11 5-4 4 4 4"/>',
  right: '<path d="m7 5 4 4-4 4"/>',
  up: '<path d="m5 11 4-4 4 4"/>',
  down: '<path d="m5 7 4 4 4-4"/>',
  minus: '<path d="M4.2 9h9.6"/>',
  close: '<path d="m5.2 5.2 7.6 7.6M12.8 5.2l-7.6 7.6"/>',
  paste: '<rect x="4" y="3.4" width="10" height="12.2" rx="1.4"/><path d="M7 3.4V2.6h4v.8M6.8 8.2h4.4M6.8 11.2h3"/>',
  undo: '<path d="M6.8 4.6 3.4 8l3.4 3.4"/><path d="M3.6 8h7.2a3.8 3.8 0 0 1 0 7.6H8.6"/>',
  redo: '<path d="M11.2 4.6 14.6 8l-3.4 3.4"/><path d="M14.4 8H7.2a3.8 3.8 0 0 0 0 7.6h2.2"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="9" cy="4" r="1.4"/><circle cx="9" cy="9" r="1.4"/><circle cx="9" cy="14" r="1.4"/></g>',
  fillall: '<path d="M3 4.5h7M3 9h7M3 13.5h7"/><path d="m12.5 7 2 2-2 2M14.5 9h-3"/>',
  save: '<path d="M9 2.8v8.6M5.6 8 9 11.4 12.4 8"/><path d="M3.2 12.2v2c0 .4.3.8.8.8h10c.5 0 .8-.4.8-.8v-2"/>',
  copy: '<rect x="6.2" y="6.2" width="8.6" height="8.6" rx="1.4"/>'
    + '<path d="M11.8 6.2V4.6c0-.8-.6-1.4-1.4-1.4H4.6c-.8 0-1.4.6-1.4 1.4v5.8c0 .8.6 1.4 1.4 1.4h1.6"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="6.5" cy="4.5" r="1.3"/><circle cx="11.5" cy="4.5" r="1.3"/>'
    + '<circle cx="6.5" cy="9" r="1.3"/><circle cx="11.5" cy="9" r="1.3"/>'
    + '<circle cx="6.5" cy="13.5" r="1.3"/><circle cx="11.5" cy="13.5" r="1.3"/></g>',
};

function ico(name, className) {
  return `<svg class="${className || ''}" viewBox="0 0 18 18" fill="none" stroke="currentColor"`
    + ` stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`
    + (ICONS[name] || '') + `</svg>`;
}

/**
 * A button that is a glyph. It says what it is in two places, the tooltip and the label a screen
 * reader is given, because a picture on its own says it in neither.
 */
function iconButton(name, attributes, kind, title) {
  return `<button type="button" class="iconbtn${kind ? ' ' + kind : ''}" ${attributes || ''}`
    + ` title="${esc(title)}" aria-label="${esc(title)}">${ico(name)}</button>`;
}

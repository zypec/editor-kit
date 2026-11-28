/**
 * What every piece of the kit's interface leans on, read before them: {@code $}, {@code esc},
 * {@code plain}, and {@code kit}, where a product hooks itself in.
 *
 * <p>The pieces are plain scripts, not modules: they share the page's global scope, as the product's
 * own scripts do, and are read in this order: base, icons, controls, popups, colorpicker, ask,
 * dialog, toasts, sortable, theme. A product's script may change a hook in {@code kit} at any time
 * before it is used.
 */
const $ = id => document.getElementById(id);

function esc(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
}

/** A server's message may be colored with MiniMessage tags; the page is not a console. */
function plain(text) {
  return String(text).replace(/<\/?[a-z_][^<>]*>/gi, '');
}

const kit = {
  /** What a dropdown row's drawn label (the sixth of a value's fields) becomes as HTML. */
  drawn: drawn => String(drawn),
  /** The z-index a window opens at, so a product with windows of its own can put one above another. */
  dialogLayer: () => 24,
  /** Told when a window closes, however it closes. */
  onDialogClose: () => {},
  /** Said under a question asked with {@code final}: true for done at once, 'gone' for for good. */
  notes: {final: 'This is done at once.', gone: 'This is done at once and cannot be undone.'},
  /** Where this browser keeps the theme chosen. */
  themeKey: 'zypec-theme',
  /** Told when the theme changes, for whatever the page draws itself in the theme's colors. */
  onTheme: () => {},
  /** The words of the theme switch. */
  themeNames: {auto: 'Auto', light: 'Light', dark: 'Dark'},
};

/**
 * Puts a piece's markup into the page where the product's page does not already have it, so a
 * page can lay a window out its own way or leave it to the kit.
 */
function kitMarkup(id, html) {
  if (document.getElementById(id)) return;
  const holder = document.createElement('div');
  holder.innerHTML = html.trim();
  document.body.appendChild(holder.firstElementChild);
}

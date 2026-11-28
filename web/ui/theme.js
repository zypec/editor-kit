/**
 * Auto, Light and Dark, stepped through the way the wiki steps through them: auto first, then the
 * theme auto is showing at the moment, then the other, so leaving auto always changes the picture.
 * Kept in this browser between visits; the page itself never needs it to draw.
 */
/**
 * A button marked {@code data-themebtn}, with a {@code data-themetext} inside for the word, turns
 * it; the page's head should stamp the kept theme before anything is drawn:
 * {@code document.documentElement.setAttribute('data-theme', localStorage.getItem(kit.themeKey))}.
 */

function themeState() {
  const stamped = document.documentElement.getAttribute('data-theme');
  return stamped === 'dark' || stamped === 'light' ? stamped : 'auto';
}

function themeOrder() {
  const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const other = system === 'dark' ? 'light' : 'dark';
  const now = themeState();
  return {cycle: ['auto', system, other], at: now === system ? 1 : now === other ? 2 : 0};
}

function paintThemeButtons() {
  const now = themeState();
  const {cycle, at} = themeOrder();
  const showing = now !== 'auto' ? now : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  for (const button of document.querySelectorAll('[data-themebtn]')) {
    button.querySelector('[data-themetext]').textContent = kit.themeNames[now];
    button.title = (now === 'auto' ? 'Following the system (' + showing + ')' : 'Forced ' + now)
      + ', next: ' + kit.themeNames[cycle[(at + 1) % 3]];
  }
}

/**
 * Turns the theme over with a circle growing from where it was asked for, where the browser can;
 * at once where it cannot, or where the reader asked for less motion.
 */
function turnTheme(apply, from) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || still || !from) {
    apply();
    return;
  }
  const box = from.getBoundingClientRect();
  const x = box.left + box.width / 2, y = box.top + box.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => document.documentElement.animate(
    {clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`]},
    {duration: 600, easing: 'cubic-bezier(.65, 0, .35, 1)', pseudoElement: '::view-transition-new(root)'}))
    .catch(() => {});
}

function nextTheme(from) {
  const {cycle, at} = themeOrder();
  const next = cycle[(at + 1) % 3];
  turnTheme(() => {
    if (next === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', next);
    try {
      if (next === 'auto') localStorage.removeItem(kit.themeKey);
      else localStorage.setItem(kit.themeKey, next);
    } catch (unavailable) {}
    paintThemeButtons();
    kit.onTheme();
  }, from);
}

for (const button of document.querySelectorAll('[data-themebtn]')) button.onclick = () => nextTheme(button);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  paintThemeButtons();
  kit.onTheme();
});
paintThemeButtons();


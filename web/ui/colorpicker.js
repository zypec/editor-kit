/**
 * The page's own color picker, in a {@link floatBox} under the field: a square of saturation and
 * value, a strip of hue and the hex typed. Read after popups.js.
 */
function pickColor(field) {
  const started = field.value;
  let [hue, saturation, value] = hsvOf(field.value);

  const box = floatBox(field, 'colorpick', `<div class="cpsv"><span class="cpdot"></span></div>`
    + `<div class="cphue"><span class="cpthumb"></span></div>`
    + `<div class="cprow"><span class="cpnow"></span><input class="mono" data-cphex spellcheck="false" maxlength="7"></div>`,
    false, () => {
      if (field.value !== started) field.dispatchEvent(new Event('change', {bubbles: true}));
    });
  const square = box.querySelector('.cpsv');
  const strip = box.querySelector('.cphue');
  const typed = box.querySelector('[data-cphex]');

  const paint = exact => {
    const hex = exact || hexOfHsv(hue, saturation, value);
    square.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hue}, 100%, 50%))`;
    const dot = box.querySelector('.cpdot');
    dot.style.left = saturation * 100 + '%';
    dot.style.top = (1 - value) * 100 + '%';
    dot.style.background = hex;
    box.querySelector('.cpthumb').style.left = hue / 360 * 100 + '%';
    box.querySelector('.cpnow').style.background = hex;
    if (!exact) typed.value = hex;
    if (field.value.toLowerCase() !== hex) {
      field.value = hex;
      field.dispatchEvent(new Event('input', {bubbles: true}));
    }
  };
  const drag = (element, move) => element.onpointerdown = event => {
    event.preventDefault();
    const follow = at => {
      const area = element.getBoundingClientRect();
      move(Math.max(0, Math.min(1, (at.clientX - area.left) / (area.width || 1))),
        Math.max(0, Math.min(1, (at.clientY - area.top) / (area.height || 1))));
      paint();
    };
    follow(event);
    if (element.setPointerCapture) element.setPointerCapture(event.pointerId);
    element.onpointermove = follow;
    element.onpointerup = element.onpointercancel = () => { element.onpointermove = element.onpointerup = null; };
  };
  drag(square, (x, y) => {
    saturation = x;
    value = 1 - y;
  });
  drag(strip, x => { hue = Math.min(x * 360, 359.9); });
  typed.oninput = () => {
    const written = typed.value.trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(written)) return;
    const hex = (written.startsWith('#') ? written : '#' + written).toLowerCase();
    [hue, saturation, value] = hsvOf(hex);
    paint(hex);
  };
  typed.onkeydown = event => { if (event.key === 'Enter') closeSlotPick(); };
  paint(String(field.value).toLowerCase());
  typed.value = field.value;
}

function hsvOf(hex) {
  const number = parseInt(String(hex || '#ffffff').slice(1), 16) || 0;
  const [r, g, b] = [(number >> 16) & 255, (number >> 8) & 255, number & 255].map(part => part / 255);
  const max = Math.max(r, g, b);
  const span = max - Math.min(r, g, b);
  let hue = 0;
  if (span) hue = max === r ? ((g - b) / span) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return [(hue * 60 + 360) % 360, max ? span / max : 0, max];
}

function hexOfHsv(hue, saturation, value) {
  const part = n => {
    const k = (n + hue / 60) % 6;
    return Math.round((value - value * saturation * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return '#' + [part(5), part(3), part(1)].map(n => n.toString(16).padStart(2, '0')).join('');
}

/**
 * The page's own color picker, opened for every color box in place of the browser's: that one is
 * the operating system's, drawn in its look and outside the page. The box keeps its value and its
 * events, {@code input} while the color moves, {@code change} once the picker closes, as the
 * browser's does, so whatever listens to it cannot tell the difference.
 */
document.addEventListener('click', event => {
  const field = event.target.closest ? event.target.closest('input[type="color"]') : null;
  if (!field) return;
  event.preventDefault();
  pickColor(field);
}, true);

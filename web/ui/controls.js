/**
 * Points at something for a moment, the same way everywhere: scrolled into view and outlined (see
 * .foundflash in shell.css).
 */
function flash(target, block) {
  if (!target) return;
  target.scrollIntoView({block: block || 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  target.classList.remove('foundflash');
  void target.offsetWidth;
  target.classList.add('foundflash');
  clearTimeout(target.flashTimer);
  target.flashTimer = setTimeout(() => target.classList.remove('foundflash'), 2000);
}

/**
 * A button that acts only once it has been held down for a moment, filling as it is held; let go
 * early and nothing happens. For something that cannot be stepped back over from the page, beside a
 * button it is easy to hit by mistake: a click by mistake opens nothing, and what the hold leads to
 * (Reset's confirmation, for one) is only reached on purpose. A plain click says how it works on the
 * button itself.
 */
function holdToConfirm(button, hint, action, ms = 1100) {
  const label = button.querySelector('span') || button;
  const said = label.textContent;
  let timer = null, began = 0, back = null;
  button.style.setProperty('--hold', ms + 'ms');
  const start = event => {
    if (timer || button.disabled) return;
    if (event.type === 'keydown' && (event.repeat || (event.key !== 'Enter' && event.key !== ' '))) return;
    if (event.type === 'pointerdown' && event.button !== 0) return;
    event.preventDefault();
    clearTimeout(back);
    label.textContent = said;
    began = performance.now();
    button.classList.add('holding');
    timer = setTimeout(() => {
      timer = null;
      button.classList.remove('holding');
      button.classList.add('held');
      setTimeout(() => button.classList.remove('held'), 700);
      action();
    }, ms);
  };
  const stop = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    button.classList.remove('holding');
    if (performance.now() - began < ms * 0.6) {
      label.textContent = hint;
      back = setTimeout(() => { label.textContent = said; }, 1600);
    }
  };
  button.addEventListener('pointerdown', start);
  button.addEventListener('keydown', start);
  for (const name of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) button.addEventListener(name, stop);
  button.addEventListener('click', event => event.preventDefault());
  button.addEventListener('contextmenu', event => { if (timer) event.preventDefault(); });
}

/**
 * The one button that opens or folds every card of a room at once, the same in every room whose
 * cards fold. Both of its words stand in the same place, the one not said kept invisible, so it is as
 * wide as the longer and does not change size when it turns over. Its chevrons turn over with it,
 * from where they pointed to where they point now, when it is what was just clicked, which is why a
 * room drawn again by the click still shows the turn.
 */
let foldAllTurned = false;

function foldAllButton(open) {
  const turned = foldAllTurned;
  foldAllTurned = false;
  return `<button type="button" class="small foldall${open ? ' open' : ''}${turned ? ' turned' : ''}" data-foldall`
    + ` aria-label="${open ? 'Collapse all' : 'Expand all'}">`
    + `<svg class="ico" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"`
    + ` stroke-linejoin="round" aria-hidden="true"><path class="up" d="m5.5 6.5 3.5-3.5 3.5 3.5"/><path class="down" d="M5.5 11.5 9 15l3.5-3.5"/></svg>`
    + `<span class="words"><span class="say expand">Expand all</span><span class="say collapse">Collapse all</span></span></button>`;
}

/**
 * Wires a room's button: {@code isOpen} says whether every card is open now, {@code setAll} opens or
 * folds them all and draws the room again.
 */
function wireFoldAll(root, isOpen, setAll) {
  const button = root.querySelector('[data-foldall]');
  if (button) button.onclick = () => {
    foldAllTurned = true;
    setAll(!isOpen());
  };
}

/** The same button told that a single card was opened or folded, without the room being drawn again. */
function turnFoldAll(root, open) {
  const button = root.querySelector('[data-foldall]');
  if (!button || button.classList.contains('open') === open) return;
  button.classList.remove('turned');
  void button.offsetWidth;
  button.classList.toggle('open', open);
  button.classList.add('turned');
  button.setAttribute('aria-label', open ? 'Collapse all' : 'Expand all');
}

/**
 * True or false as a switch rather than as a word in a box. The checkbox underneath is the value,
 * the same bargain the dropdowns are on, so everything that reads a field still reads one.
 */
function switchField(id, value, attributes) {
  const on = String(value) === 'true';
  return `<label class="switch"><input type="checkbox"${id ? ` id="${id}"` : ''} ${attributes || ''}`
    + (on ? ' checked' : '') + `><span class="track"></span>`
    + `<span class="word">${on ? 'true' : 'false'}</span></label>`;
}

/**
 * A switch's value reads true or false, as everything else on the page reads .value, where a
 * checkbox would answer "on".
 */
function wireSwitches(root) {
  [...root.querySelectorAll('.switch input')].forEach(box => {
    const word = box.parentElement.querySelector('.word');
    box.addEventListener('change', () => {
      if (word) word.textContent = box.checked ? 'true' : 'false';
    });
    Object.defineProperty(box, 'value', {
      configurable: true,
      get: () => box.checked ? 'true' : 'false',
      set: written => { box.checked = String(written) === 'true'; if (word) word.textContent = box.checked ? 'true' : 'false'; },
    });
  });
}

/**
 * A dropdown of our own, wrapped around a real {@code <select>} that stays in the page, hidden.
 *
 * <p>The browser's own list cannot be styled past a point and looks like nothing else here; a list
 * built out of divs cannot be read by anything that asks a field for its value. Keeping the select
 * as the value and drawing the list ourselves is what gets both, every {@code .value} in this page
 * still means what it meant, and the thing a reader clicks is ours.
 */
function select(id, values, current, className) {
  return choiceHtml(`${id ? `id="${id}" ` : ''}${className ? `data-class="${className}"` : ''}`, values, current, className);
}

/**
 * A dropdown's label: the value's name, and after it, in gray, what is said about it (a version's
 * date), so the name is what stands out in the list and on the button. A value is written
 * {@code [value, label]} or {@code [value, label, aside]}.
 */
/**
 * How many choices a list holds before it opens with a box to filter them by.
 */
const CHOICE_FILTER_FROM = 12;

function choiceLabel(label, aside, ramp, drawn) {
  return (drawn ? `<span class="plate">${kit.drawn(drawn)}</span>` : esc(label))
    + (aside ? `<span class="choiceaside">${esc(aside)}</span>` : '')
    + (ramp && ramp.length ? `<i class="rampmini choiceramp" style="background:linear-gradient(90deg, ${esc(ramp.join(', '))})"></i>` : '');
}

/**
 * A value may be written {@code [value, label, aside, group, ramp, drawn]}: the list then shows a
 * heading above the first of each group, a strip of the colors a ramp runs through where one is
 * given, and a drawn name ({@code kit.drawn}) in place of the label where one is. One longer than {@link CHOICE_FILTER_FROM} opens with a box that narrows
 * it as it is typed in, by the value and by its label. What is typed there is the list's own: a form
 * that listens to every field it holds never hears it.
 */
function choiceHtml(attributes, values, current, className) {
  const chosen = String(current === null || current === undefined ? '' : current);
  const labels = values.map(value => Array.isArray(value) ? value : [value, value === '' ? 'none' : value]);
  const shown = labels.find(([value]) => String(value) === chosen) || labels[0] || ['', 'none'];
  let group = null;
  const heading = row => {
    if (!row[3] || row[3] === group) return '';
    group = row[3];
    return `<div class="choicehead">${esc(group)}</div>`;
  };

  return `<div class="choice"${className ? ` data-class="${className}"` : ''}>`
    + `<select ${attributes} class="native">`
    + labels.map(([value, label, aside]) =>
        `<option value="${esc(value)}"${String(value) === chosen ? ' selected' : ''}>${esc(aside ? label + ' (' + aside + ')' : label)}</option>`).join('')
    + `</select>`
    + `<button type="button" class="choicebtn"><span class="choicenow">${choiceLabel(shown[1], shown[2], shown[4], shown[5])}</span>`
    + `<span class="grow"></span><span class="chev" aria-hidden="true"></span></button>`
    + `<div class="choicelist" hidden>`
    + (labels.length > CHOICE_FILTER_FROM ? `<input type="search" class="choicefind" placeholder="Filter" aria-label="Filter the list">` : '')
    + labels.map(row => heading(row) + `<button type="button" class="choiceopt${String(row[0]) === chosen ? ' on' : ''}" `
        + `data-value="${esc(row[0])}" data-find="${esc((row[0] + ' ' + row[1]).toLowerCase())}">${choiceLabel(row[1], row[2], row[4], row[5])}</button>`).join('')
    + `</div></div>`;
}

/**
 * Makes every dropdown in a piece of the page ours: the button opens the list, a row writes the
 * value into the select underneath and tells the page it changed, exactly as the browser would.
 */
function wireChoices(root) {
  [...root.querySelectorAll('.choice')].forEach(choice => {
    const native = choice.querySelector('select.native');
    const list = choice.querySelector('.choicelist') || choice.choiceList;
    const now = choice.querySelector('.choicenow');
    if (!list) return;
    choice.choiceList = list;

    choice.querySelector('.choicebtn').onclick = event => {
      event.stopPropagation();
      const open = !list.hidden;
      closeChoices();
      if (!open) openChoice(choice, list);
    };

    const find = list.querySelector('.choicefind');
    if (find && !list.dataset.filtering) {
      list.dataset.filtering = '1';
      for (const kind of ['input', 'change'])
        list.addEventListener(kind, event => {
          if (event.target !== find) return;
          event.stopImmediatePropagation();
          if (kind === 'input') filterChoices(list, find.value);
        }, true);
      find.onclick = event => event.stopPropagation();
      find.onkeydown = event => {
        if (event.key === 'Escape') return closeChoices();
        if (event.key !== 'Enter') return;
        event.preventDefault();
        const first = [...list.querySelectorAll('.choiceopt')].find(option => !option.hidden);
        if (first) first.click();
      };
    }

    [...list.querySelectorAll('.choiceopt')].forEach(option => option.onclick = event => {
      event.stopPropagation();
      native.value = option.dataset.value;
      now.innerHTML = option.innerHTML;
      [...list.querySelectorAll('.choiceopt')].forEach(other => other.classList.remove('on'));
      option.classList.add('on');
      closeChoices();
      native.dispatchEvent(new Event('change', {bubbles: true}));
      native.dispatchEvent(new Event('input', {bubbles: true}));
    });
  });
}

/**
 * An open list is lifted out to the page itself and placed over its control, below it or, where
 * there is no room, above it. Inside its control it was cut off by any box that scrolls, a
 * window's body first, and faded with any row drawn faded, so a skipped import row opened a
 * see-through list its choices could not be read in.
 */
let choiceOpen = null;

function openChoice(choice, list) {
  list.hidden = false;
  const button = choice.querySelector('.choicebtn');
  if (button) button.setAttribute('aria-expanded', 'true');
  list.classList.add('floating');
  document.body.appendChild(list);
  choiceOpen = {choice, list};
  const find = list.querySelector('.choicefind');
  if (find) {
    find.value = '';
    filterChoices(list, '');
  }
  placeChoice();
  if (find) find.focus({preventScroll: true});
}

/** Shows the choices a filter matches, and a group's heading only while one of its choices shows. */
function filterChoices(list, typed) {
  const words = String(typed || '').toLowerCase().trim();
  for (const option of list.querySelectorAll('.choiceopt')) option.hidden = !!words && !option.dataset.find.includes(words);
  for (const head of list.querySelectorAll('.choicehead')) {
    let next = head.nextElementSibling, any = false;
    for (; next && !next.matches('.choicehead'); next = next.nextElementSibling) if (!next.hidden) any = true;
    head.hidden = !any;
  }
}

function placeChoice() {
  if (!choiceOpen) return;
  const {choice, list} = choiceOpen;
  const at = choice.getBoundingClientRect();
  if (!choice.isConnected || at.bottom < 0 || at.top > innerHeight) return closeChoices();

  list.style.minWidth = at.width + 'px';
  const below = innerHeight - at.bottom - 12, above = at.top - 12;
  const downward = below >= Math.min(list.scrollHeight, 280) || below >= above;
  list.style.maxHeight = Math.max(80, Math.min(280, downward ? below : above)) + 'px';
  list.style.left = Math.max(8, Math.min(innerWidth - list.offsetWidth - 8, at.left)) + 'px';
  list.style.top = (downward ? at.bottom + 4 : at.top - 4 - list.offsetHeight) + 'px';
}

function closeChoices() {
  [...document.querySelectorAll('.choicelist')].forEach(list => list.hidden = true);
  for (const button of document.querySelectorAll('.choicebtn[aria-expanded="true"]')) button.setAttribute('aria-expanded', 'false');
  if (!choiceOpen) return;
  const {choice, list} = choiceOpen;
  choiceOpen = null;
  list.classList.remove('floating');
  if (choice.isConnected) choice.appendChild(list);
  else list.remove();
}

document.addEventListener('click', closeChoices);
addEventListener('scroll', () => requestAnimationFrame(placeChoice), true);
addEventListener('resize', () => requestAnimationFrame(placeChoice));

/**
 * The same dropdown where the field is addressed by a data attribute rather than an id. Values may
 * be written as {@code [value, label]} where the two differ.
 */
function select2(attributes, values, current) {
  return choiceHtml(attributes, values, current);
}

/**
 * Where a slider's colored part ends: at the middle of its knob, which travels the width less one
 * knob, not the whole width.
 */
function fillRange(slider) {
  const min = Number(slider.min || 0), max = Number(slider.max === '' ? 100 : slider.max), value = Number(slider.value);
  const part = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  slider.style.setProperty('--fill', `calc(8px + (100% - 16px) * ${part.toFixed(4)})`);
}

document.addEventListener('input', event => {
  if (event.target instanceof HTMLInputElement && event.target.type === 'range') fillRange(event.target);
}, true);

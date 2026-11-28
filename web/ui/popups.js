/**
 * A small box of choices opened under the control it belongs to, one at a time, closed by a click
 * anywhere else or by Escape, which then goes no further, so it does not close the window it was
 * opened from as well. It stays with its control: a page scrolled under it carries it along, and
 * it closes once its control has scrolled out of sight. The anchor may also be a point, an object
 * with only getBoundingClientRect, for a menu opened where a right click was.
 */
let slotPickAway = null;
let slotPickKey = null;
let slotPickDone = null;
let slotPickFollow = null;

/**
 * The control a box was opened from closes it again: pressing it went first to the press outside the
 * box, which shut it, and then to the control, which opened it anew. A box asked for from the control
 * that has one open is shut, and what comes back is the box's markup, unattached, so whatever the
 * caller wires up on it goes nowhere.
 */
let slotPickAnchor = null;

/**
 * A box over the page, placed by the control it opens from. A control that says it opens one
 * ({@code aria-haspopup}) is marked open while it is, so its chevron turns over as a dropdown's does.
 */
function floatBox(anchor, className, html, right, done) {
  if (anchor && anchor === slotPickAnchor && document.querySelector('.slotpick')) {
    closeSlotPick();
    const shut = document.createElement('div');
    shut.innerHTML = html;
    return shut;
  }
  closeSlotPick();
  slotPickAnchor = anchor || null;
  if (anchor && anchor.hasAttribute && anchor.hasAttribute('aria-haspopup')) anchor.setAttribute('aria-expanded', 'true');
  const box = document.createElement('div');
  box.className = 'slotpick' + (className ? ' ' + className : '');
  box.innerHTML = html;
  document.body.appendChild(box);

  const place = () => {
    const at = anchor.getBoundingClientRect();
    if (anchor.isConnected === false || at.bottom < 0 || at.top > innerHeight) return closeSlotPick();
    box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, right ? at.right - box.offsetWidth : at.left)) + 'px';
    const below = at.bottom + 4;
    box.style.top = (below + box.offsetHeight > innerHeight - 8 && at.top - box.offsetHeight - 4 > 8
      ? at.top - box.offsetHeight - 4 : Math.max(8, below)) + 'px';
  };
  place();
  for (const rows of box.querySelectorAll('.pickerrows')) {
    const more = () => rows.classList.toggle('more', rows.scrollHeight - rows.scrollTop - rows.clientHeight > 2);
    rows.addEventListener('scroll', more, {passive: true});
    more();
    rows.moreRows = more;
  }
  box.addEventListener('input', () => { for (const rows of box.querySelectorAll('.pickerrows')) if (rows.moreRows) rows.moreRows(); });
  slotPickFollow = () => requestAnimationFrame(() => { if (box.isConnected) place(); });
  addEventListener('scroll', slotPickFollow, true);
  addEventListener('resize', slotPickFollow);

  slotPickDone = done || null;
  setTimeout(() => {
    if (!box.isConnected) return;
    slotPickAway = event => {
      if (box.contains(event.target) || (anchor && anchor.contains && anchor.contains(event.target))) return;
      closeSlotPick();
    };
    slotPickKey = event => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closeSlotPick();
    };
    document.addEventListener('mousedown', slotPickAway);
    document.addEventListener('keydown', slotPickKey, true);
  }, 0);
  return box;
}

function closeSlotPick() {
  [...document.querySelectorAll('.slotpick')].forEach(box => box.remove());
  if (slotPickAnchor && slotPickAnchor.hasAttribute && slotPickAnchor.hasAttribute('aria-haspopup')) slotPickAnchor.setAttribute('aria-expanded', 'false');
  if (slotPickAway) document.removeEventListener('mousedown', slotPickAway);
  if (slotPickKey) document.removeEventListener('keydown', slotPickKey, true);
  if (slotPickFollow) {
    removeEventListener('scroll', slotPickFollow, true);
    removeEventListener('resize', slotPickFollow);
  }
  slotPickAway = slotPickKey = slotPickFollow = null;
  slotPickAnchor = null;
  const done = slotPickDone;
  slotPickDone = null;
  if (done) done();
}

/**
 * The page's one tooltip, in its own look: under the thing it is about and centered on it, or over it
 * where there is no room below. Everything that says something on hover says it here, an argument's
 * badge, a field's problem, and every title in the page (see below), so no part of the editor has a
 * tooltip of its own kind.
 */
function balloon(at, text) {
  const existing = $('balloon');
  if (existing) existing.remove();
  if (!at || !text) return;

  const box = document.createElement('div');
  box.id = 'balloon';
  box.className = 'balloon';
  box.setAttribute('role', 'tooltip');
  box.textContent = text;
  document.body.appendChild(box);

  const where = at.getBoundingClientRect();
  const below = where.bottom + 6 + box.offsetHeight <= innerHeight - 8;
  box.style.top = (below ? where.bottom + 6 : Math.max(8, where.top - 6 - box.offsetHeight)) + 'px';
  box.style.left = Math.max(8, Math.min(innerWidth - box.offsetWidth - 8, where.left + where.width / 2 - box.offsetWidth / 2)) + 'px';
}

/**
 * Every title in the page shown in the balloon rather than by the browser, which waits a second and
 * draws its own box in the system's look. While the pointer is on something, every title from it up
 * to the page is lifted off (the browser falls back to an outer one when the inner one is gone) and
 * put back when it leaves, so whatever reads or writes them meanwhile still finds them; one written
 * again while the pointer is there is lifted again, or the browser's box came up beside ours. A
 * {@code data-tip} is shown at once: it is there to be read.
 */
let tipFor = null, tipTimer = null, tipLifted = [];

function liftTitle(element) {
  const titled = element.getAttribute('title');
  if (titled === null) return;
  element.dataset.heldTitle = titled;
  element.removeAttribute('title');
  if (!tipLifted.includes(element)) tipLifted.push(element);
}

function hideTip() {
  clearTimeout(tipTimer);
  tipFor = null;
  for (const element of tipLifted) {
    if (element.dataset.heldTitle === undefined) continue;
    if (!element.hasAttribute('title')) element.setAttribute('title', element.dataset.heldTitle);
    delete element.dataset.heldTitle;
  }
  tipLifted = [];
  if ($('balloon')) balloon(null);
}

document.addEventListener('mouseover', event => {
  const tipped = event.target.closest ? event.target.closest('[title], [data-tip], [data-held-title]') : null;
  if (tipped === tipFor) return;
  hideTip();
  if (!tipped) return;
  const text = tipped.dataset.tip || tipped.getAttribute('title') || tipped.dataset.heldTitle;
  for (let up = tipped; up && up !== document.documentElement; up = up.parentElement) liftTitle(up);
  if (!text) return;
  tipFor = tipped;
  tipTimer = setTimeout(() => { if (tipFor === tipped && tipped.isConnected) balloon(tipped, text); },
    tipped.dataset.tip ? 0 : 380);
});
document.addEventListener('mouseout', event => {
  if (tipFor && !tipFor.contains(event.relatedTarget)) hideTip();
});
new MutationObserver(changes => {
  if (!tipFor) return;
  for (const change of changes)
    if (change.target.hasAttribute('title') && change.target.contains(tipFor)) liftTitle(change.target);
}).observe(document.documentElement, {subtree: true, attributes: true, attributeFilter: ['title']});
for (const name of ['mousedown', 'keydown', 'wheel']) addEventListener(name, () => { if (tipFor) hideTip(); }, true);
addEventListener('blur', hideTip);

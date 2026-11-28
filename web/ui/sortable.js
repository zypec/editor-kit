/**
 * A list whose things are picked up and put down elsewhere in it, one way everywhere, so a drag
 * looks and answers the same in every part of the page.
 *
 * <p>The thing under the pointer is marked {@code dropbefore} or {@code dropafter} by which half of
 * it the pointer is over, across for a row of chips and down for a column of cards, and the one
 * being carried {@code dragging}. With the keyboard, Alt and an arrow on a thing's handle moves it
 * one place, which is the same move a drop makes.
 *
 * <pre>
 *   sortable(items, {
 *     move(key, beside, behind, from, onto),  what a drop or a key does: key goes next to beside
 *     key: item => item.dataset.key,          what an item is called (the default)
 *     axis: 'y',                              'x' for a row, where the arrows go across
 *     handle: item => item,                   what is picked up; null leaves an item fixed
 *     accepts: (from, onto) => true,          where something may go
 *   })
 * </pre>
 */
function sortable(items, options) {
  const list = [...items];
  const key = options.key || (item => item.dataset.key);
  const axis = options.axis || 'y';
  const handle = options.handle || (item => item);
  const accepts = options.accepts || (() => true);
  let carried = null;

  const clear = () => {
    list.forEach(item => item.classList.remove('dropbefore', 'dropafter'));
    dropLine(null);
  };
  const behind = (item, event) => {
    const box = item.getBoundingClientRect();
    return axis === 'x' ? event.clientX > box.left + box.width / 2 : event.clientY > box.top + box.height / 2;
  };
  const open = (from, onto) => from && from !== onto && accepts(from, onto);
  const earlier = axis === 'x' ? ['ArrowLeft', 'ArrowUp'] : ['ArrowUp', 'ArrowLeft'];
  const later = axis === 'x' ? ['ArrowRight', 'ArrowDown'] : ['ArrowDown', 'ArrowRight'];

  for (const item of list) {
    const grip = handle(item);
    if (!grip) continue;
    grip.draggable = true;

    grip.addEventListener('dragstart', event => {
      if (event.target !== grip || event.target.closest('input, select, textarea')) return;
      carried = item;
      item.classList.add('dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', key(item));
      }
    });
    grip.addEventListener('dragend', () => {
      if (carried) carried.classList.remove('dragging');
      carried = null;
      clear();
    });
    item.addEventListener('dragover', event => {
      if (!open(carried, item)) return;
      event.preventDefault();
      event.stopPropagation();
      clear();
      const after = behind(item, event);
      item.classList.add(after ? 'dropafter' : 'dropbefore');
      dropLine(item, list[list.indexOf(item) + (after ? 1 : -1)], after, axis);
    });
    item.addEventListener('dragleave', event => {
      if (!item.contains(event.relatedTarget)) {
        item.classList.remove('dropbefore', 'dropafter');
        dropLine(null);
      }
    });
    item.addEventListener('drop', event => {
      if (!open(carried, item)) return;
      event.preventDefault();
      event.stopPropagation();
      const from = carried;
      carried = null;
      clear();
      options.move(key(from), key(item), behind(item, event), from, item);
    });

    grip.addEventListener('keydown', event => {
      if (!event.altKey || (!earlier.includes(event.key) && !later.includes(event.key))) return;
      const forward = later.includes(event.key);
      const company = list.filter(other => other === item || accepts(item, other));
      const next = company[company.indexOf(item) + (forward ? 1 : -1)];
      if (!next) return;
      event.preventDefault();
      options.move(key(item), key(next), forward, item, next);
    });
  }

  /**
   * What is being carried, for something beside the list that takes a drop of its own: the card a
   * line can be dropped into the end of.
   */
  return {carried: () => carried, clear};
}

/**
 * Where a drop lands, drawn as one straight line in the gap between two things rather than on the
 * edge of the one under the pointer: a mark on a card followed its rounded corners and stood out of
 * it at both ends. One line for the page, over everything, the same in every room.
 */
function dropLine(item, neighbour, after, axis) {
  let line = document.getElementById('dropline');
  if (!item) {
    if (line) line.hidden = true;
    return;
  }
  if (!line) {
    line = document.createElement('div');
    line.id = 'dropline';
    document.body.appendChild(line);
  }
  const box = item.getBoundingClientRect();
  const near = neighbour && neighbour.isConnected ? neighbour.getBoundingClientRect() : null;
  if (axis === 'x') {
    const beside = near && Math.abs(near.top - box.top) < box.height / 2 ? near : null;
    const x = after ? (beside ? (box.right + beside.left) / 2 : box.right + 3) : (beside ? (beside.right + box.left) / 2 : box.left - 3);
    Object.assign(line.style, {left: (x - 1) + 'px', top: box.top + 'px', width: '2px', height: box.height + 'px'});
  } else {
    const under = near && Math.abs(near.left - box.left) < box.width / 2 ? near : null;
    const y = after ? (under ? (box.bottom + under.top) / 2 : box.bottom + 3) : (under ? (under.bottom + box.top) / 2 : box.top - 3);
    Object.assign(line.style, {left: box.left + 'px', top: (y - 1) + 'px', width: box.width + 'px', height: '2px'});
  }
  line.hidden = false;
}

/**
 * An order of keys with one moved next to another, as a drop or a key asks.
 */
function movedNextTo(order, key, beside, behind) {
  const rest = order.filter(one => one !== key);
  const at = rest.indexOf(beside);
  rest.splice(at < 0 ? rest.length : at + (behind ? 1 : 0), 0, key);
  return rest;
}

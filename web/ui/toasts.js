/**
 * A word from the page in a corner of its own: {@code kind} is ok, warn or bad, and any other class
 * the product styles. A success goes by itself after {@code stay} milliseconds; anything else waits
 * to be read and dismissed.
 */
kitMarkup('toasts', '<div id="toasts"></div>');

function toast(kind, title, lines, stay) {
  const box = document.createElement('div');
  box.className = 'toast ' + kind;
  box.innerHTML = `<div class="lines"><b>${esc(title)}</b>`
    + (lines || []).map(line => `<div class="err">${esc(plain(line))}</div>`).join('')
    + `</div><button type="button" title="Dismiss">×</button>`;

  box.querySelector('button').onclick = () => box.remove();
  $('toasts').appendChild(box);

  if (kind === 'ok') setTimeout(() => box.remove(), stay || 2600);
  return box;
}

function clearToasts(kind) {
  [...$('toasts').children].forEach(box => {
    if (!kind || box.classList.contains(kind)) box.remove();
  });
}

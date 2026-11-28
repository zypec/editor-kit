/**
 * A short question over the page, in place of the browser's own {@code prompt} and
 * {@code confirm}: those are drawn in the browser's look rather than the editor's, stop the page
 * while they are open, and cannot say why an answer was refused without closing first.
 *
 * <p>Kept apart from {@link dialog} and drawn over everything, so it can be asked from inside a
 * window.
 *
 * <p>{@code title}, {@code text}, {@code value} (a field to type in, when given), {@code placeholder},
 * {@code doneLabel}, {@code danger}, {@code final} (true or 'gone', which says {@code kit.notes} under
 * it), {@code cancel()} and {@code done(answer)}, which answers with a reason the answer will not
 * do, said in the window, or with nothing, which closes it.
 */
kitMarkup('ask', `<div id="ask" hidden><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="asktitle">
  <h2 id="asktitle"></h2>
  <p id="asktext"></p>
  <p id="askfinal" hidden></p>
  <input id="askfield" class="mono" spellcheck="false" autocomplete="off">
  <footer>
    <span class="note bad grow" id="asksays"></span>
    <button type="button" class="quiet" id="askcancel">Cancel</button>
    <button type="button" class="primary" id="askdone">OK</button>
  </footer>
</div></div>`);

let asking = null;

function ask(options) {
  asking = options;
  const field = $('askfield');
  const typed = options.value !== undefined;

  $('asktitle').textContent = options.title;
  $('asktext').textContent = options.text || '';
  $('asktext').hidden = !options.text;
  $('askfinal').textContent = options.final === 'gone' ? kit.notes.gone : options.final ? kit.notes.final : '';
  $('askfinal').classList.toggle('gone', options.final === 'gone');
  $('askfinal').hidden = !options.final;
  field.hidden = !typed;
  field.value = typed ? options.value : '';
  field.placeholder = options.placeholder || '';
  $('askdone').textContent = options.doneLabel || 'OK';
  $('askdone').classList.toggle('danger', !!options.danger);
  $('asksays').textContent = '';
  $('ask').hidden = false;

  if (typed) {
    field.focus();
    field.select();
  } else $('askdone').focus();
}

function closeAsk() {
  asking = null;
  $('ask').hidden = true;
}

function cancelAsk() {
  const open = asking;
  closeAsk();
  if (open && open.cancel) open.cancel();
}

function answerAsk() {
  const open = asking;
  if (!open) return;
  const refused = open.done($('askfield').value.trim());
  if (refused) $('asksays').textContent = refused;
  else if (asking === open) closeAsk();
}

$('askcancel').onclick = cancelAsk;
$('askdone').onclick = answerAsk;
$('askfield').onkeydown = event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  answerAsk();
};

/**
 * Whether to go ahead with something that cannot be taken back. {@code final} as for {@link ask}.
 */
function askSure(question, label, then, final) {
  ask({title: question, doneLabel: label || 'Remove', danger: true, final, done: () => void then()});
}

/**
 * A window over the page for something asked as a whole: {@code title}, {@code body} (HTML), and
 * {@code done(body)}, which answers with a reason it cannot be done yet, said in the window rather
 * than in a toast behind it, or with nothing, which closes it.
 *
 * <p>Also: {@code doneLabel} (Add), {@code only} for no Cancel, {@code wide}, {@code badge}, a word
 * at the header's right, {@code back: {label, run}}, a way back to the window it was opened from,
 * and {@code wire(body)}, called once the body is in the page. Its layer is {@code kit.dialogLayer()}.
 */
kitMarkup('dialog', `<div id="dialog" hidden><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="dialogtitle">
  <header><h2 id="dialogtitle"></h2><span class="grow"></span><span class="dialogbadge" id="dialogbadge" hidden></span></header>
  <div id="dialogbody"></div>
  <footer>
    <button type="button" class="quiet" id="dialogback" hidden></button>
    <span class="note bad grow" id="dialogsays"></span>
    <button type="button" class="quiet" id="dialogcancel">Cancel</button>
    <button type="button" class="primary" id="dialogdone">Add</button>
  </footer>
</div></div>`);

let dialogOpen = null;

function dialog(options) {
  dialogOpen = options;
  $('dialogtitle').textContent = options.title;
  $('dialogbody').innerHTML = options.body;
  $('dialogdone').textContent = options.doneLabel || 'Add';
  $('dialogdone').disabled = false;
  $('dialogcancel').hidden = !!options.only;
  $('dialogsays').textContent = '';
  $('dialog').querySelector('.sheet').classList.toggle('wide', !!options.wide);
  $('dialog').querySelector('.sheet').classList.remove('wider');
  $('dialogbadge').textContent = options.badge || '';
  $('dialogbadge').hidden = !options.badge;
  $('dialogback').hidden = !options.back;
  $('dialogback').innerHTML = options.back ? ico('back', 'ico') + esc(options.back.label) : '';
  $('dialogback').onclick = options.back ? () => options.back.run() : null;
  $('dialog').style.zIndex = kit.dialogLayer();
  $('dialog').hidden = false;
  wireChoices($('dialogbody'));
  wireSwitches($('dialogbody'));
  if (options.wire) options.wire($('dialogbody'));
  const first = $('dialogbody').querySelector('input:not([type=hidden]):not([type=checkbox])');
  if (first) first.focus();
}

function closeDialog() {
  dialogOpen = null;
  kit.onDialogClose();
  $('dialog').hidden = true;
  $('dialog').querySelector('.sheet').classList.remove('wider');
  $('dialogbadge').hidden = true;
  $('dialogback').hidden = true;
  $('dialogbody').innerHTML = '';
}

$('dialogcancel').onclick = closeDialog;
$('dialogdone').onclick = () => {
  if (!dialogOpen) return;
  const refused = dialogOpen.done($('dialogbody'));
  if (refused) $('dialogsays').textContent = refused;
  else closeDialog();
};

import '/dist/components/ds-text.js';
import '/dist/components/ds-input.js';
import '/dist/components/ds-select.js';
import '/dist/components/ds-modal.js';
import '/dist/components/ds-button-filled.js';
import '/dist/components/ds-button-unfilled.js';

const form = document.querySelector('#settings');
const modal = document.querySelector('#review-dialog');
const saveStatus = document.querySelector('#status');
let pendingAnnouncement;
function clearSaveStatus() {
  clearTimeout(pendingAnnouncement);
  saveStatus.replaceChildren();
}
form.addEventListener('reset', clearSaveStatus);
const delivery = document.querySelector('#delivery');
delivery.options = [
  { value: 'daily', label: 'Daily summary' },
  { value: 'weekly', label: 'Weekly summary' },
];
form.addEventListener('submit', event => {
  event.preventDefault();
  clearSaveStatus();
  const data = new FormData(form);
  document.querySelector('#summary').textContent = `${data.get('name')}: ${data.get('delivery')}`;
  modal.open = true;
});
document.querySelector('#cancel').addEventListener('click', () => { modal.open = false; });
document.querySelector('#save').addEventListener('click', () => {
  // The background status is inert until the dialog leaves the top layer.
  modal.addEventListener('dsAfterClose', announceSave, { once: true });
  modal.open = false;
});
function announceSave() {
  // In Safari, updating in the same frame as focus restoration can drop the
  // polite announcement. Model the asynchronous save separately from dismissal.
  pendingAnnouncement = setTimeout(() => {
    saveStatus.textContent = 'Notification settings saved.';
  }, 800);
}
await document.fonts.ready;
await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
document.documentElement.dataset.ready = 'true';

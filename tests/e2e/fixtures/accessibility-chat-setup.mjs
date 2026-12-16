import '/dist/components/ds-message-scroller.js';
import '/dist/components/ds-message.js';
import '/dist/components/ds-message-bubble.js';
import '/dist/components/ds-message-composer.js';
import '/dist/components/ds-agent-response.js';
import '/dist/components/ds-text.js';

const transcript = document.querySelector('ds-message-scroller');
const composer = document.querySelector('ds-message-composer');
const status = document.querySelector('[role="status"] ds-text');
let latest = transcript.querySelector('ds-message');
let turn = 0;
let stream;

// A local scripted reply lets reviewers listen to the live log without a backend.
composer.addEventListener('dsSubmit', event => {
  const message = document.createElement('ds-message');
  message.messageId = `question-${++turn}`;
  message.author = 'You';
  message.direction = 'outgoing';
  const bubble = document.createElement('ds-message-bubble');
  bubble.variant = 'user';
  bubble.textContent = event.detail.text;
  message.append(bubble);
  composer.value = '';
  composer.status = 'streaming';
  transcript.busy = true;
  const response = document.createElement('ds-agent-response');
  response.author = 'Dispatch';
  response.messageId = `answer-${turn}`;
  status.textContent = '';
  latest.after(message);
  message.after(response);
  latest = response;
  const chunks = ['Truck 42', ' will arrive', ' at noon.'];
  let content = '';
  response.streaming = true;
  stream = setInterval(() => {
    content += chunks.shift();
    const state = chunks.length ? 'streaming' : 'complete';
    response.parts = [{ id: 'arrival', type: 'markdown', state, content }];
    if (!chunks.length) finish('Dispatch reply complete.');
  }, 700);
});

function finish(summary) {
  clearInterval(stream);
  latest.streaming = false;
  latest.parts = latest.parts.map(part => ({ ...part, state: 'complete' }));
  composer.status = 'ready';
  transcript.busy = false;
  status.textContent = summary;
}

composer.addEventListener('dsStop', () => finish('Response stopped.'));

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const PORT = 3999;
const url = (path) => `http://localhost:${PORT}${path}`;

async function join() {
  const page = await fetch(url('/'));
  const cookie = page.headers.get('set-cookie').split(';')[0];
  return {
    send: async (action, body) =>
      (await fetch(url(`/${action}`), { method: 'POST', headers: { cookie }, body: JSON.stringify(body) })).status,
    seats: async () => {
      const events = await fetch(url('/events'), { headers: { cookie } });
      const reader = events.body.getReader();
      const { value } = await reader.read();
      await reader.cancel();
      return JSON.parse(new TextDecoder().decode(value).slice('data: '.length)).seats;
    },
  };
}

test('each player sees only which seats are theirs and moves only their own color', async (t) => {
  const server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT } });
  t.after(() => server.kill());
  await once(server.stdout, 'data');

  const black = await join();
  const white = await join();
  assert.equal(await black.send('sit', { color: 'black' }), 204);
  assert.equal(await white.send('sit', { color: 'white' }), 204);
  assert.deepEqual(await black.seats(), { black: 'you', white: 'friend' });
  assert.deepEqual(await white.seats(), { black: 'friend', white: 'you' });
  assert.equal(await white.send('move', { row: 2, col: 3 }), 400);
  assert.equal(await black.send('move', { row: 2, col: 3 }), 204);
});

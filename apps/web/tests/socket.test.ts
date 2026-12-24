import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ReconnectingSocket } from '../src/services/socket.ts';

class FakeWebSocket {
  static all: FakeWebSocket[] = [];
  readyState = 0;
  sent: unknown[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (e: { data: string }) => void;
  constructor(public_url: string) {
    this.url = public_url;
    FakeWebSocket.all.push(this);
  }
  url: string;
  send(data: unknown) { this.sent.push(data); }
  close() { this.drop(); }
  open() { this.readyState = 1; this.onopen?.(); }
  drop() { this.readyState = 3; this.onclose?.(); }
}

function setup(t: any) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  FakeWebSocket.all = [];
  const states: string[] = [];
  const messages: any[] = [];
  const reopened: number[] = [];
  const socket = new ReconnectingSocket({
    url: () => `ws://x/${FakeWebSocket.all.length}`,
    onMessage: (m) => messages.push(m),
    onState: (s) => states.push(s),
    onReopen: () => reopened.push(FakeWebSocket.all.length),
    create: (url) => new FakeWebSocket(url) as unknown as WebSocket,
  });
  return { socket, states, messages, reopened, sockets: FakeWebSocket.all, tick: (ms: number) => t.mock.timers.tick(ms) };
}

test('reconnects after a drop and says so', (t) => {
  const s = setup(t);
  s.sockets[0].open();
  assert.deepEqual(s.reopened, [], 'the first connection is not a reconnection');
  s.sockets[0].drop();
  assert.equal(s.states.at(-1), 'reconnecting');
  s.tick(1000);
  assert.equal(s.sockets.length, 2);
  s.sockets[1].open();
  assert.deepEqual(s.states, ['connecting', 'open', 'reconnecting', 'open']);
  assert.deepEqual(s.reopened, [2]);
  assert.equal(s.sockets[1].url, 'ws://x/1', 'the address is rebuilt, so a new token is picked up');
});

test('waits longer after each failure, up to a cap, and starts over after a success', (t) => {
  const s = setup(t);
  const waits: number[] = [];
  for (let i = 0; i < 7; i++) {
    s.sockets.at(-1)!.drop();
    const before = s.sockets.length;
    let waited = 0;
    while (s.sockets.length === before) { s.tick(250); waited += 250; assert.ok(waited <= 20000); }
    waits.push(waited);
  }
  assert.deepEqual(waits, [500, 1000, 2000, 4000, 8000, 10000, 10000]);
  s.sockets.at(-1)!.open();
  s.sockets.at(-1)!.drop();
  const before = s.sockets.length;
  s.tick(500);
  assert.equal(s.sockets.length, before + 1);
});

test('closing on purpose never reconnects or reports state', (t) => {
  const s = setup(t);
  s.sockets[0].open();
  s.socket.close();
  s.tick(60000);
  assert.equal(s.sockets.length, 1);
  assert.deepEqual(s.states, ['connecting', 'open']);
});

test('closing while waiting to reconnect cancels the attempt', (t) => {
  const s = setup(t);
  s.sockets[0].drop();
  s.socket.close();
  s.tick(60000);
  assert.equal(s.sockets.length, 1);
});

test('send reports whether the data went out', (t) => {
  const s = setup(t);
  assert.equal(s.socket.send('early'), false);
  s.sockets[0].open();
  assert.equal(s.socket.send('now'), true);
  assert.deepEqual(s.sockets[0].sent, ['now']);
  s.sockets[0].drop();
  assert.equal(s.socket.send('late'), false);
});

test('a broken message does not stop later ones', (t) => {
  t.mock.method(console, 'error', () => {});
  const s = setup(t);
  s.sockets[0].onmessage!({ data: '{not json' });
  s.sockets[0].onmessage!({ data: '{"type":"status"}' });
  assert.deepEqual(s.messages, [{ type: 'status' }]);
});

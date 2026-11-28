import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import TelegramBot from 'node-telegram-bot-api';

import { cancelHungPolls } from '../../../src/apps/telegram-bot/polling-watchdog.js';

const silentLogger = { warn: () => {} };

// Fake Telegram API: the first getUpdates hangs forever, the second returns one message.
function createFakeTelegram() {
  const state = { requests: 0, hungSocketClosed: false };
  const server = http.createServer((req, res) => {
    state.requests += 1;
    if (state.requests === 1) {
      req.socket.on('close', () => { state.hungSocketClosed = true; });
      return;
    }
    const message = { message_id: 1, chat: { id: 1 }, text: 'hola' };
    const result = state.requests === 2 ? [{ update_id: 1, message }] : [];
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, result }));
  });
  return { server, state };
}

describe('cancelHungPolls', () => {
  let fake;
  let bot;

  beforeEach(async () => {
    fake = createFakeTelegram();
    fake.server.listen(0, '127.0.0.1');
    await once(fake.server, 'listening');
    bot = new TelegramBot('123:abc', {
      polling: { autoStart: false, interval: 10, params: { timeout: 0 } },
      baseApiUrl: `http://127.0.0.1:${fake.server.address().port}`,
    });
    cancelHungPolls({ bot, logger: silentLogger, requestMarginMs: 100 });
  });

  afterEach(async () => {
    await bot.stopPolling();
    fake.server.closeAllConnections();
    fake.server.close();
  });

  it('cancels a hung poll, closes its socket and keeps polling', async () => {
    const received = once(bot, 'message');
    bot.startPolling({ restart: true });
    const [message] = await received;
    assert.equal(message.text, 'hola');
    assert.equal(fake.state.hungSocketClosed, true);
  });

  it('keeps the poll cancellable, as the library restart needs', () => {
    const poll = bot.getUpdates({ timeout: 0 });
    assert.equal(typeof poll.cancel, 'function');
    poll.cancel();
  });
});

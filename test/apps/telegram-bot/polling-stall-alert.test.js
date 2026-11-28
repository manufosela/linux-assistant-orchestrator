import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { alertWhenPollingStalls } from '../../../src/apps/telegram-bot/polling-watchdog.js';

const ALERT_AFTER_MS = 600_000;

function createBotStub() {
  let failing = false;
  const bot = {
    getUpdates: () => (failing ? Promise.reject(new Error('EAI_AGAIN')) : Promise.resolve([{ update_id: 7 }])),
  };
  return { bot, fail: () => { failing = true; } };
}

function createLoggerStub() {
  const entries = { info: [], error: [] };
  const record = (level) => (data, msg) => entries[level].push({ data, msg });
  return { entries, info: record('info'), error: record('error') };
}

describe('alertWhenPollingStalls', () => {
  let clock;
  let stub;
  let logger;
  let alerts;
  let watchdog;

  beforeEach(() => {
    clock = 1_000_000;
    stub = createBotStub();
    logger = createLoggerStub();
    alerts = [];
    watchdog = alertWhenPollingStalls({
      bot: stub.bot,
      logger,
      onStalled: async (info) => alerts.push(info),
      alertAfterMs: ALERT_AFTER_MS,
      now: () => clock,
    });
  });

  it('passes the updates through and counts a successful poll as a heartbeat', async () => {
    clock += ALERT_AFTER_MS;
    assert.deepEqual(await stub.bot.getUpdates({ timeout: 10 }), [{ update_id: 7 }]);
    clock += ALERT_AFTER_MS;
    await watchdog.check();
    assert.equal(alerts.length, 0);
  });

  it('alerts when no poll has succeeded for longer than alertAfterMs', async () => {
    stub.fail();
    clock += ALERT_AFTER_MS;
    await assert.rejects(stub.bot.getUpdates({ timeout: 10 }));
    clock += 60_000;
    await watchdog.check();
    assert.deepEqual(alerts, [{ minutes: 11 }]);
    assert.equal(logger.entries.error.length, 1);
  });

  it('alerts once while stalled, logs the recovery and re-arms the alert', async () => {
    clock += ALERT_AFTER_MS + 1;
    await watchdog.check();
    clock += 60_000;
    await watchdog.check();
    assert.equal(alerts.length, 1);

    await stub.bot.getUpdates({ timeout: 10 });
    await watchdog.check();
    assert.equal(logger.entries.info.length, 1);

    clock += ALERT_AFTER_MS + 1;
    await watchdog.check();
    assert.equal(alerts.length, 2);
  });

  it('leaves no check timer behind when started twice and then stopped', async (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    watchdog.start();
    watchdog.start();
    watchdog.stop();
    clock += ALERT_AFTER_MS * 2;
    t.mock.timers.tick(60_000);
    await Promise.resolve();
    assert.equal(watchdog.isRunning(), false);
    assert.equal(alerts.length, 0);
  });

  it('logs a failing alert instead of throwing it', async () => {
    watchdog = alertWhenPollingStalls({
      bot: createBotStub().bot,
      logger,
      onStalled: async () => {
        throw new Error('Telegram unreachable');
      },
      alertAfterMs: ALERT_AFTER_MS,
      now: () => clock,
    });
    clock += ALERT_AFTER_MS + 1;
    await watchdog.check();
    assert.equal(logger.entries.error.length, 2);
  });
});

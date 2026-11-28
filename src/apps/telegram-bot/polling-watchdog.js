/**
 * Keeps the Telegram long-polling loop from hanging for good.
 *
 * node-telegram-bot-api schedules the next poll only after the previous
 * getUpdates settles, and its requests have no timeout: one hung connection to
 * api.telegram.org leaves the bot deaf while outgoing messages keep working
 * (LUI-BUG-0022). This wraps `bot.getUpdates` so a poll that outlives its
 * long-poll timeout plus `requestMarginMs` is cancelled. The library's promise
 * is a cancellable Bluebird one: cancelling aborts the socket, runs the loop's
 * `finally` (which schedules the next poll with the same offset, so no update
 * is lost) and keeps `.cancel()` available for the library's own restarts.
 *
 * @param {{ bot: { getUpdates: Function }, logger: import('pino').Logger, requestMarginMs?: number }} deps
 */
export function cancelHungPolls({ bot, logger, requestMarginMs = 30_000 }) {
  const getUpdates = bot.getUpdates.bind(bot);
  bot.getUpdates = (form = {}) => {
    const limitMs = (form.timeout ?? 0) * 1000 + requestMarginMs;
    const pending = getUpdates(form);
    const hangTimer = setTimeout(() => {
      logger.warn({ limitMs }, 'Telegram poll hung, cancelling it');
      pending.cancel();
    }, limitMs);
    return pending.finally(() => clearTimeout(hangTimer));
  };
}

/**
 * Alerts once when no poll has succeeded for `alertAfterMs` (failing polls keep
 * the loop alive but still leave the bot deaf), and logs the recovery.
 * Every successful `bot.getUpdates` is the heartbeat; `.then` keeps the
 * library's promise cancellable.
 *
 * @param {{ bot: { getUpdates: Function }, logger: import('pino').Logger,
 *   onStalled: (info: { minutes: number }) => Promise<void>,
 *   alertAfterMs?: number, checkIntervalMs?: number, now?: () => number }} deps
 * @returns {{ start: () => void, stop: () => void, check: () => Promise<void> }}
 */
export function alertWhenPollingStalls({
  bot,
  logger,
  onStalled,
  alertAfterMs = 600_000,
  checkIntervalMs = 60_000,
  now = Date.now,
}) {
  let lastPollAt = now();
  let alerted = false;
  let timer = null;

  const getUpdates = bot.getUpdates.bind(bot);
  bot.getUpdates = (form) =>
    getUpdates(form).then((updates) => {
      lastPollAt = now();
      return updates;
    });

  async function check() {
    const staleMs = now() - lastPollAt;
    if (staleMs <= alertAfterMs) {
      if (alerted) logger.info('Telegram polling recovered');
      alerted = false;
      return;
    }
    if (alerted) return;
    alerted = true;
    const minutes = Math.round(staleMs / 60_000);
    logger.error({ minutes }, 'Telegram polling stalled: no messages received');
    try {
      await onStalled({ minutes });
    } catch (error) {
      logger.error({ err: error.message }, 'Could not send the Telegram polling alert');
    }
  }

  function start() {
    stop();
    lastPollAt = now();
    timer = setInterval(() => {
      check().catch((error) => logger.error({ err: error.message }, 'Telegram polling watchdog failed'));
    }, checkIntervalMs);
    timer.unref?.();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
  }

  return { start, stop, check, isRunning: () => timer !== null };
}

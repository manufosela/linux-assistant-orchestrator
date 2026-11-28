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

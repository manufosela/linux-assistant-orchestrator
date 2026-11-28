import TelegramBot from 'node-telegram-bot-api';

import { alertWhenPollingStalls, cancelHungPolls } from './polling-watchdog.js';

/**
 * Creates and configures a Telegram bot instance.
 * Uses long-polling mode for simple deployment without a public HTTPS endpoint.
 *
 * @param {string} token
 * @param {import('pino').Logger} logger
 * @param {{ onPollingStalled: (info: { minutes: number }) => Promise<void> }} options
 * @returns {{ bot: TelegramBot, start: () => void, stop: () => Promise<void> }}
 */
export function createTelegramBot(token, logger, { onPollingStalled }) {
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN is required. Set it in your .env file.');
  }

  const bot = new TelegramBot(token, { polling: false });
  cancelHungPolls({ bot, logger });
  const stallAlert = alertWhenPollingStalls({ bot, logger, onStalled: onPollingStalled });

  /**
   * Starts the bot polling loop.
   */
  function start() {
    bot.startPolling({ restart: true });
    stallAlert.start();
    logger.info('Telegram bot polling started');
  }

  /**
   * Stops the bot and cleans up.
   *
   * @returns {Promise<void>}
   */
  async function stop() {
    stallAlert.stop();
    await bot.stopPolling();
    logger.info('Telegram bot polling stopped');
  }

  return { bot, start, stop };
}

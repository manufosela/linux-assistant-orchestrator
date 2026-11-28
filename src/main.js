import { setGlobalDispatcher, Agent } from 'undici';
import { loadConfig } from './infrastructure/config/load-config.js';
import { createLogger } from './infrastructure/logger/create-logger.js';
import { createScheduler } from './infrastructure/scheduler/scheduler.js';
import { createDangerousCommandDetector } from './modules/security/dangerous-command-detector.js';
import { createApprovalService } from './modules/security/approval-service.js';
import { createAllowedChatPolicy } from './modules/security/allowed-chat-policy.js';
import { createLlmProvider } from './modules/llm/llm-provider-factory.js';
import { createLlmService } from './modules/llm/llm-service.js';
import { createDownloadRulesRepository } from './modules/downloads/download-rules-repository.js';
import { createFileClassifier } from './modules/downloads/file-classifier.js';
import { createLlmFileClassifier } from './modules/downloads/llm-file-classifier.js';
import { createDownloadClassifier } from './modules/downloads/download-classifier.js';
import { createFileMover } from './modules/downloads/file-mover.js';
import { createDownloadWatcher } from './modules/downloads/download-watcher.js';
import { createDownloadReportStore } from './modules/downloads/download-report-store.js';
import { createAssistantStatusService } from './modules/assistant/assistant-status-service.js';
import { createTelegramBot } from './apps/telegram-bot/create-telegram-bot.js';
import { createTelegramCommandRouter } from './apps/telegram-bot/telegram-command-router.js';
import { registerTelegramHandlers } from './apps/telegram-bot/telegram-message-handler.js';
import { createWebApp } from './apps/web/create-web-app.js';
import { createUrlFetcher } from './modules/web/url-fetcher.js';
import { createWebSearchService } from './modules/web/web-search.js';
import { createToolRegistry } from './modules/agent/tool-registry.js';
import { createToolAgent } from './modules/agent/tool-agent.js';
import { buildAgentTools } from './modules/agent/build-agent-tools.js';
import { createHomeAssistantClient } from './modules/home-assistant/ha-client.js';
import { createHomeAssistantStateCache } from './modules/home-assistant/ha-state-cache.js';
import { createSmartHomeAssistantClient } from './modules/home-assistant/ha-smart-client.js';
import { createAlexaAnnouncer } from './modules/home-assistant/ha-alexa-announcer.js';
import { createHouseAverageFilter } from './modules/home-assistant/sensor-filter.js';
import { createNotificationService } from './modules/notifications/notification-service.js';
import { createNotificationLogStore } from './modules/notifications/notification-log-store.js';
import { createTelegramNotificationChannel } from './modules/notifications/telegram-notification-channel.js';
import { buildClusterTargets } from './modules/cluster/cluster-targets.js';
import { createClusterHealthChecker } from './modules/cluster/cluster-health-checker.js';
import { createClusterHistoryStore } from './modules/cluster/cluster-history-store.js';
import { createClusterStatusService } from './modules/cluster/cluster-status-service.js';
import { createClusterWatcher } from './modules/cluster/cluster-watcher.js';
import { createClusterStateStore } from './modules/cluster/cluster-state-store.js';
import { createTemperatureWatcher } from './modules/temperature/temperature-watcher.js';
import { createBatteryTracker } from './modules/battery/battery-tracker.js';
import { createBatteryHistoryStore } from './modules/battery/battery-history-store.js';
import { createDishwasherWatcher } from './modules/dishwasher/dishwasher-watcher.js';
import { createDishwasherHistoryStore } from './modules/dishwasher/dishwasher-history-store.js';
import { createWeatherWatcher, createRestDayCheck } from './modules/weather/weather-watcher.js';
import { createWeatherStore } from './modules/weather/weather-store.js';
import { createDailyHealthReport } from './modules/health/daily-health-report.js';
import { createTuyaGuardian } from './modules/health/tuya-guardian.js';
import { createPrometheusClient } from './modules/prometheus/prometheus-client.js';
import { createGoogleAuth } from './modules/google/google-auth.js';
import { createGmailClient } from './modules/email/gmail-client.js';
import { createGmailLabels } from './modules/email/gmail-labels.js';
import { createGmailDigest, scheduleDaily as scheduleDailyGmailDigest } from './modules/email/gmail-digest.js';
import { createDigestConfigStore } from './modules/email/digest-config-store.js';
import { createDigestLastRunStore } from './modules/email/digest-last-run-store.js';
import { createDigestRunner } from './modules/email/digest-runner.js';
import { createSummaryStore } from './modules/email/summary-store.js';
import { createGoogleCalendarClient } from './modules/calendar/google-calendar-client.js';
import { createGoogleDriveClient } from './modules/drive/google-drive-client.js';
import { createWhisperClient } from './modules/whisper/whisper-client.js';
import { createMediaTranscriber } from './modules/media/media-transcriber.js';
import { createTranscriptSummariser } from './modules/summarisation/transcript-summariser.js';
import { createYoutubeSubtitleFetcher } from './modules/youtube/youtube-subtitle-fetcher.js';
import { createYoutubeAudioFetcher } from './modules/youtube/youtube-audio-fetcher.js';
import { createYoutubeService } from './modules/youtube/youtube-service.js';
import { createInboxStore } from './modules/inbox/inbox-store.js';
import { createInboxRouter } from './modules/inbox/inbox-router.js';
import { createInboxProcessor } from './modules/inbox/inbox-processor.js';
import { createMarkitdownClient } from './modules/inbox/markitdown-client.js';
import { createUrlCapture } from './modules/inbox/url-capture.js';
import { createInboxQuery } from './modules/inbox/inbox-query.js';
import { createInboxReader } from './modules/inbox/inbox-reader.js';

const startTime = new Date();

async function main() {
  const config = loadConfig();
  const logger = createLogger({
    level: config.logLevel,
    name: config.assistantName,
    pretty: config.env === 'development',
  });

  logger.info({ name: config.assistantName, env: config.env }, 'Assistant starting');

  // Infrastructure
  const scheduler = createScheduler();

  // Security
  const dangerousCommandDetector = createDangerousCommandDetector();
  const approvalService = createApprovalService(logger);
  const allowedChatPolicy = createAllowedChatPolicy(config.telegram.allowedChatIds, logger);

  // LLM
  let llmProvider;
  try {
    llmProvider = createLlmProvider(config.llm, logger);
  } catch (error) {
    logger.error({ err: error.message }, 'Failed to create LLM provider');
    process.exit(1);
  }
  const llmService = createLlmService(llmProvider, config.llm, logger);

  // Downloads
  const rulesRepository = createDownloadRulesRepository(config.downloads.rulesPath, logger);
  const fileClassifier = createFileClassifier(rulesRepository);
  const llmFileClassifier = createLlmFileClassifier(llmService, rulesRepository, logger);
  const fileMover = createFileMover(logger);
  const downloadWatcher = createDownloadWatcher(config.downloads.watchPath, logger);

  // LUI-TSK-0066: clasificador semántico de descargas (heurística + LLM)
  // para el endpoint POST /api/classify-download que usa el script
  // move-tg-to-nas.sh del portátil.
  const downloadClassifier = createDownloadClassifier({ llmService, logger });

  // Wire download pipeline: new file → classify → move
  downloadWatcher.onNewFile(async (filePath) => {
    let classification = await fileClassifier.classify(filePath);

    if (!classification.matched && config.downloads.enableLlmClassification) {
      logger.debug({ filePath }, 'Rule-based classification failed — trying LLM');
      classification = await llmFileClassifier.classify(filePath);
    }

    if (classification.matched && classification.rule) {
      const result = await fileMover.moveToDirectory(filePath, classification.rule.targetPath);
      if (result.success) {
        logger.info(
          { filePath, targetPath: result.targetPath, method: classification.method, rule: classification.rule.name },
          'File organised'
        );
      } else if (result.skipped) {
        logger.warn({ filePath, reason: result.skipReason }, 'File move skipped');
      } else {
        logger.error({ filePath, err: result.error }, 'File move failed');
      }
    } else {
      logger.info({ filePath }, 'No matching rule — file left in place');
    }
  });

  // Assistant status
  const moduleStatuses = [
    { name: 'telegram', status: config.telegram.botToken ? 'enabled' : 'disabled', note: config.telegram.botToken ? undefined : 'No bot token' },
    { name: 'downloads', status: 'enabled' },
    { name: 'llm', status: 'enabled', note: `provider: ${config.llm.provider}` },
    { name: 'email', status: 'placeholder', note: `provider: ${config.email.provider}` },
    { name: 'calendar', status: 'placeholder', note: `provider: ${config.calendar.provider}` },
    { name: 'planning-game', status: config.planningGame.baseUrl ? 'enabled' : 'placeholder' },
    { name: 'code-agents', status: config.codeAgents.enableRemoteCodeTasks ? 'enabled' : 'disabled' },
    { name: 'web', status: config.web.enabled ? 'enabled' : 'disabled', note: config.web.enabled ? `${config.web.host}:${config.web.port}` : undefined },
    { name: 'cluster', status: config.cluster.enabled ? 'enabled' : 'disabled' },
    { name: 'prometheus', status: config.prometheus.enabled ? 'enabled' : 'disabled' },
    { name: 'temperature', status: config.temperature.enabled ? 'enabled' : 'disabled' },
    { name: 'battery', status: config.battery.enabled ? 'enabled' : 'disabled' },
    { name: 'dishwasher', status: config.dishwasher.enabled ? 'enabled' : 'disabled' },
    { name: 'weather', status: config.weather.enabled ? 'enabled' : 'disabled' },
    { name: 'health', status: config.health.enabled ? 'enabled' : 'disabled' },
    { name: 'tuya-guardian', status: config.tuya.guardianEnabled ? 'enabled' : 'disabled' },
  ];

  const statusService = createAssistantStatusService({
    assistantName: config.assistantName,
    startTime,
    modules: moduleStatuses,
  });

  // Cluster monitoring infrastructure (shared by the watcher and the Telegram command)
  const clusterTargets = buildClusterTargets(config.cluster);
  const clusterHealthChecker = createClusterHealthChecker({ logger });
  const clusterHistoryStore = createClusterHistoryStore({
    filePath: config.cluster.historyPath,
    logger,
  });
  const clusterStatusService = createClusterStatusService({
    healthChecker: clusterHealthChecker,
    targets: clusterTargets,
    historyStore: clusterHistoryStore,
  });

  // Prometheus — on-demand "is anything down?" checks. No watcher, no alerts:
  // it is only queried when the user explicitly asks (Telegram or web).
  const prometheusClient = config.prometheus.enabled
    ? createPrometheusClient({
        baseUrl: config.prometheus.baseUrl,
        timeoutMs: config.prometheus.timeoutMs,
        logger,
      })
    : null;
  if (!prometheusClient) {
    logger.info('Prometheus integration disabled (set PROMETHEUS_ENABLED=true to enable)');
  }

  // Web tools (URL fetch + search) — shared with the web app, CLI and Telegram
  const urlFetcher = createUrlFetcher({
    logger,
    allowPrivateNetworks: config.webTools.urlFetch.allowPrivateNetworks,
    privateAllowlist: config.webTools.urlFetch.privateAllowlist,
  });
  const webSearch = config.webTools.search.baseUrl
    ? createWebSearchService({
        baseUrl: config.webTools.search.baseUrl,
        apiKey: config.webTools.search.apiKey,
        logger,
      })
    : undefined;

  let homeAssistant;
  let homeAssistantStateCache;
  let alexaAnnouncer;
  let haServiceClient;
  // /api/states de HA: lo comparten el parte diario, el guardián Tuya y el informe.
  const haFetchStates = config.homeAssistant.baseUrl && config.homeAssistant.token
    ? async () => {
      const res = await fetch(`${config.homeAssistant.baseUrl}/api/states`, {
        headers: { Authorization: `Bearer ${config.homeAssistant.token}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`HA ${res.status}`);
      return res.json();
    }
    : undefined;
  if (config.homeAssistant.baseUrl && config.homeAssistant.token) {
    const baseClient = createHomeAssistantClient({
      baseUrl: config.homeAssistant.baseUrl,
      token: config.homeAssistant.token,
      language: config.homeAssistant.language,
      agentId: config.homeAssistant.agentId,
      logger,
    });
    homeAssistantStateCache = createHomeAssistantStateCache({
      baseUrl: config.homeAssistant.baseUrl,
      token: config.homeAssistant.token,
      logger,
    });
    homeAssistantStateCache.start().catch((error) =>
      logger.warn({ err: error?.message }, 'HA state cache initial load failed (will retry)'),
    );
    homeAssistant = createSmartHomeAssistantClient({
      haClient: baseClient,
      stateCache: homeAssistantStateCache,
      logger,
      // Mismo criterio que el temperature-watcher (LUI-TSK-0081): la media que
      // se responde al preguntar y la que dispara el aviso deben coincidir.
      houseAverageFilter: createHouseAverageFilter({
        excludePattern: config.temperature.excludePattern,
        outdoorEntity: config.temperature.outdoorEntity,
        requireArea: config.temperature.requireArea,
      }),
    });
    alexaAnnouncer = createAlexaAnnouncer({ haClient: baseClient, logger });
    haServiceClient = baseClient;
  }

  // Google: OAuth2 + Gmail + Calendar (read-only)
  let googleAuth;
  let gmailClient;
  let gmailLabels;
  let gmailDigest;
  let calendarClient;
  let driveClient;
  if (config.google.credentialsPath && config.google.tokensPath) {
    googleAuth = createGoogleAuth({
      credentialsPath: config.google.credentialsPath,
      tokensPath: config.google.tokensPath,
      logger,
    });
    gmailClient = createGmailClient({ googleAuth, llmService, logger });
    gmailLabels = createGmailLabels({ googleAuth, llmService, logger });
    gmailDigest = createGmailDigest({ googleAuth, llmService, gmailLabels, logger });
    calendarClient = createGoogleCalendarClient({ googleAuth, logger });
    driveClient = createGoogleDriveClient({ googleAuth, logger });
  }

  // LUI-BUG-0004: subir headersTimeout/bodyTimeout del fetch global a 30 min
  // para que Whisper pueda procesar audios largos sin que undici aborte a
  // los 5 min por defecto. Hay que hacerlo ANTES de crear ningún cliente.
  // Sólo aplicamos esto si hay endpoint Whisper configurado, para no afectar
  // a deploys que no lo usan.
  if (config.whisper.baseUrl) {
    setGlobalDispatcher(new Agent({
      headersTimeout: config.whisper.timeoutMs,
      bodyTimeout: config.whisper.timeoutMs,
    }));
    logger.info({ timeoutMs: config.whisper.timeoutMs }, 'undici global dispatcher set for long Whisper requests');
  }

  // Whisper + summariser compartidos entre /youtube y /transcribe.
  // Sin baseUrl no hay ni transcripción ni resumen-de-audio: ambos comandos
  // responderán "no configurado" y el resto del bot seguirá funcionando.
  const sharedWhisperClient = config.whisper.baseUrl
    ? createWhisperClient({
        baseUrl: config.whisper.baseUrl,
        model: config.whisper.model,
        apiKey: config.whisper.apiKey,
        timeoutMs: config.whisper.timeoutMs,
        logger,
      })
    : undefined;

  const sharedSummariser = sharedWhisperClient
    ? createTranscriptSummariser({
        llmService,
        chunkChars: config.youtube.summaryChunkChars,
        logger,
        module: 'media',
      })
    : undefined;

  // YouTube transcription pipeline (subs → audio → whisper → llm summary).
  const youtubeService = sharedWhisperClient
    ? createYoutubeService({
        subtitleFetcher: createYoutubeSubtitleFetcher({
          ytdlpBin: config.youtube.ytdlpBin,
          timeoutMs: config.youtube.subtitleTimeoutMs,
          logger,
        }),
        audioFetcher: createYoutubeAudioFetcher({
          ytdlpBin: config.youtube.ytdlpBin,
          timeoutMs: config.youtube.audioTimeoutMs,
          logger,
        }),
        whisperClient: sharedWhisperClient,
        llmService,
        defaultLanguage: config.youtube.defaultLanguage,
        summaryChunkChars: config.youtube.summaryChunkChars,
        summariseModel: config.youtube.summariseModel,
        logger,
      })
    : undefined;

  // Local media transcriber: ficheros video/audio subidos por Telegram o
  // pasados por la CLI. Comparte whisperClient y summariser con youtube.
  const mediaTranscriber = sharedWhisperClient
    ? createMediaTranscriber({
        whisperClient: sharedWhisperClient,
        summariser: sharedSummariser,
        ffmpegBin: 'ffmpeg',
        maxBytes: config.media.maxBytes,
        maxDurationSec: config.media.maxDurationSec,
        defaultLanguage: config.youtube.defaultLanguage,
        logger,
      })
    : undefined;

  // Inbox: storage + classifier + dispatcher. Telegram inbound items
  // (documents, photos, voice, audio, video) land in the store, get classified
  // by the LLM-backed router, and dispatched to the matching action
  // (note → notes/, descartar → marked discarded, foto/doc/voz → pending
  // downstream cards).
  // Digest config store (LUI-TSK-0063): persistencia de qué etiquetas se
  // envían a diario en modo LISTA vs RESUMEN. Anula los defaults de .env
  // si el fichero existe.
  const digestConfigStore = createDigestConfigStore({
    statePath: `${config.gmailDigest.cachePath}/state.json`,
    defaults: {
      listLabels: config.gmailDigest.listLabels,
      summaryLabels: config.gmailDigest.summaryLabels,
    },
    logger,
  });

  // LUI-TSK-0064: last-run por etiqueta (qué ids enviamos ayer, para
  // marcarlos como leídos hoy) + runner que orquesta el cron por etiqueta.
  const digestLastRunStore = createDigestLastRunStore({
    dir: `${config.gmailDigest.cachePath}/last-run`,
    logger,
  });
  const summaryStore = createSummaryStore({
    dir: `${config.gmailDigest.cachePath}/summaries`,
    logger,
  });
  const digestRunner = gmailDigest && gmailLabels
    ? createDigestRunner({
        gmailDigest,
        gmailLabels,
        lastRunStore: digestLastRunStore,
        summaryStore,
        llmService,
        logger,
      })
    : null;

  const inboxStore = createInboxStore({ inboxPath: config.inbox.path, logger });
  const inboxRouter = createInboxRouter({
    llmService,
    classifyModel: config.inbox.classifyModel || null,
    logger,
  });
  const markitdownClient = config.inbox.markitdownUrl
    ? createMarkitdownClient({
        baseUrl: config.inbox.markitdownUrl,
        timeoutMs: config.inbox.markitdownTimeoutMs,
        logger,
      })
    : null;
  if (!markitdownClient) {
    logger.info('Markitdown extraction disabled (set MARKITDOWN_URL to enable)');
  }
  const inboxProcessor = createInboxProcessor({
    router: inboxRouter,
    inboxStore,
    notesPath: config.inbox.notesPath,
    markitdownClient,
    driveClient: config.inbox.driveFolderId ? driveClient : null,
    driveInboxFolderId: config.inbox.driveFolderId || null,
    mediaTranscriber,
    logger,
  });
  if (!config.inbox.driveFolderId) {
    logger.info('Drive upload disabled (set DRIVE_INBOX_FOLDER_ID to enable)');
  }
  // URL capture has its own flow: urlFetcher already extracts text + title,
  // so we skip the router/markitdown and store the result directly.
  const urlCapture = createUrlCapture({ urlFetcher, inboxStore, logger });
  const inboxQuery = createInboxQuery({ inboxStore, logger });
  const inboxReader = createInboxReader({
    inboxQuery,
    llmService,
    summariseModel: config.inbox.summariseModel || null,
    summaryLanguage: config.inbox.summaryLanguage,
    summaryChunkChars: config.inbox.summaryChunkChars,
    logger,
  });

  // Registro de avisos (LUI-TSK-0100): todo se guarda aquí; solo lo urgente va a Telegram.
  const notificationLogStore = createNotificationLogStore({ filePath: config.notifications.logPath, logger });
  await notificationLogStore.load();

  // Telegram bot
  let bot = null;
  let telegramStop = async () => {};
  /** @type {import('./modules/notifications/notification-service.js').NotificationChannel | null} */
  let telegramNotificationChannel = null;

  if (config.telegram.botToken) {
    const { bot: telegramBot, start, stop } = createTelegramBot(config.telegram.botToken, logger, {
      // notificationService is declared below; the watchdog only calls this minutes after start.
      onPollingStalled: ({ minutes }) =>
        notificationService.sendNotification({
          text:
            `⚠️ LUIS lleva ${minutes} minutos sin recibir tus mensajes de Telegram. ` +
            'Sigue enviando avisos, pero no lee lo que le escribes. ' +
            'Si no se arregla solo, reinicia el contenedor luis en el A6.',
          level: 'warn',
          urgent: true,
        }),
    });
    bot = telegramBot;
    telegramStop = stop;

    const notifyChatId = config.telegram.notifyChatId || config.telegram.allowedChatIds[0] || '';
    telegramNotificationChannel = createTelegramNotificationChannel(bot, notifyChatId, logger);

    const router = createTelegramCommandRouter(allowedChatPolicy, logger);

    // Agente con herramientas para el chat general (LUI-TSK-0111).
    const agentTools = buildAgentTools({
      weather: config.weather,
      webSearch,
      fetchHaStates: haFetchStates,
      haClient: haServiceClient,
      clusterStatus: clusterStatusService,
      notificationLog: notificationLogStore,
      logger,
    });
    const toolAgent = createToolAgent({ llmService, registry: createToolRegistry(agentTools, { logger }) });
    logger.info({ tools: agentTools.map((tool) => tool.name) }, 'Telegram tool agent ready');

    registerTelegramHandlers({
      bot,
      statusService,
      rulesRepository,
      llmService,
      urlFetcher,
      webSearch,
      toolAgent,
      homeAssistant,
      alexaAnnouncer,
      clusterStatus: clusterStatusService,
      prometheusClient,
      gmailClient,
      gmailLabels,
      gmailDigest,
      gmailDigestConfig: config.gmailDigest,
      digestConfigStore,
      summaryStore,
      calendarClient,
      driveClient,
      inboxStore,
      inboxProcessor,
      urlCapture,
      inboxQuery,
      inboxReader,
      youtubeService,
      mediaTranscriber,
      notificationLog: notificationLogStore,
      fetchHaStates: haFetchStates,
      router,
      logger,
    });

    bot.on('message', (message) => {
      router.route(message).catch((error) => {
        logger.error({ err: error.message }, 'Unhandled error in message routing');
      });
    });

    bot.on('error', (error) => {
      logger.error({ err: error.message }, 'Telegram bot error');
    });

    start();
  } else {
    logger.warn('TELEGRAM_BOT_TOKEN not set — Telegram bot is disabled');
  }

  // Notifications: Telegram channel when the bot is up, otherwise a no-op sink.
  // Everything is recorded in the log store; only urgent messages reach Telegram.
  const notificationService = createNotificationService(
    telegramNotificationChannel ? [telegramNotificationChannel] : [],
    logger,
    { logStore: notificationLogStore },
  );

  // Cluster watcher — monitors the 3 nodes and alerts on Telegram on failure/recovery.
  let clusterWatcher = null;
  if (config.cluster.enabled) {
    const clusterStateStore = createClusterStateStore({
      filePath: config.cluster.historyPath.replace(/history\.json$/, 'state.json'),
      logger,
    });
    clusterWatcher = createClusterWatcher({
      logger,
      scheduler,
      notificationService,
      healthChecker: clusterHealthChecker,
      targets: clusterTargets,
      historyStore: clusterHistoryStore,
      stateStore: clusterStateStore,
      quietWindowStart: config.cluster.quietWindowStart,
      quietWindowEnd: config.cluster.quietWindowEnd,
    });
    clusterWatcher.start();
  } else {
    logger.info('Cluster watcher disabled (set CLUSTER_ENABLED=true to enable)');
  }

  // Temperature watcher (LUI-TSK-0071) — vigila la temperatura de Home Assistant
  // y avisa por Telegram según temporada (verano: calor; invierno: frío).
  let temperatureWatcher = null;
  if (config.temperature.enabled && homeAssistantStateCache) {
    temperatureWatcher = createTemperatureWatcher({
      logger,
      scheduler,
      notificationService,
      stateCache: homeAssistantStateCache,
      checkIntervalMs: config.temperature.checkIntervalMs,
      summerMonths: config.temperature.summerMonths,
      winterMonths: config.temperature.winterMonths,
      summerModeEntity: config.temperature.summerModeEntity,
      summerMeanThreshold: config.temperature.summerMeanThreshold,
      summerRoomThreshold: config.temperature.summerRoomThreshold,
      winterMeanThreshold: config.temperature.winterMeanThreshold,
      winterRoomThreshold: config.temperature.winterRoomThreshold,
      reAlertRiseDelta: config.temperature.reAlertRiseDelta,
      excludePattern: config.temperature.excludePattern,
      requireArea: config.temperature.requireArea,
      outdoorEntity: config.temperature.outdoorEntity,
      summerRecoveryMean: config.temperature.summerRecoveryMean,
      winterRecoveryMean: config.temperature.winterRecoveryMean,
      quietWindowStart: config.temperature.quietWindowStart,
      quietWindowEnd: config.temperature.quietWindowEnd,
      alexaAnnouncer: config.temperature.alexaEnabled ? alexaAnnouncer : null,
      alexaTarget: config.temperature.alexaTarget,
      alexaQuietStart: config.temperature.alexaQuietStart,
      alexaQuietEnd: config.temperature.alexaQuietEnd,
      plausibleMin: config.temperature.plausibleMin,
      hysteresis: config.temperature.hysteresis,
    });
    temperatureWatcher.start();
  } else if (config.temperature.enabled) {
    logger.warn('Temperature watcher enabled but Home Assistant is not available — skipped');
  } else {
    logger.info('Temperature watcher disabled (set TEMP_WATCHER_ENABLED=true to enable)');
  }

  // Battery tracker (LUI-TSK-0083) — detecta el cambio de pila de los sensores
  // Zigbee (device_class=battery) por el salto de nivel al reponerla y avisa por
  // Telegram con la duración de la anterior.
  let batteryTracker = null;
  if (config.battery.enabled && homeAssistantStateCache) {
    const batteryStore = createBatteryHistoryStore({
      filePath: config.battery.historyPath,
      logger,
    });
    batteryTracker = createBatteryTracker({
      logger,
      scheduler,
      notificationService,
      stateCache: homeAssistantStateCache,
      store: batteryStore,
      checkIntervalMs: config.battery.checkIntervalMs,
      jumpMin: config.battery.jumpMin,
      prevMax: config.battery.prevMax,
      excludePattern: config.battery.excludePattern,
      seedCsvPath: config.battery.seedCsvPath,
    });
    batteryTracker.start();
  } else if (config.battery.enabled) {
    logger.warn('Battery tracker enabled but Home Assistant is not available — skipped');
  } else {
    logger.info('Battery tracker disabled (set BATTERY_WATCHER_ENABLED=true to enable)');
  }

  // Dishwasher stats (LUI-TSK-0086) — registra el consumo de cada lavado (Miele
  // vía HA) y avisa por Telegram con acumulados hoy/semana/mes/año.
  let dishwasherWatcher = null;
  if (config.dishwasher.enabled && homeAssistantStateCache) {
    const dishwasherStore = createDishwasherHistoryStore({
      filePath: config.dishwasher.historyPath,
      logger,
    });
    dishwasherWatcher = createDishwasherWatcher({
      logger,
      scheduler,
      notificationService,
      stateCache: homeAssistantStateCache,
      store: dishwasherStore,
      idleIntervalMs: config.dishwasher.idleIntervalMs,
      activeIntervalMs: config.dishwasher.activeIntervalMs,
      stateEntity: config.dishwasher.stateEntity,
      energyEntity: config.dishwasher.energyEntity,
      waterEntity: config.dishwasher.waterEntity,
      programEntity: config.dishwasher.programEntity,
    });
    dishwasherWatcher.start();
  } else if (config.dishwasher.enabled) {
    logger.warn('Dishwasher stats enabled but Home Assistant is not available — skipped');
  } else {
    logger.info('Dishwasher stats disabled (set DISHWASHER_WATCHER_ENABLED=true to enable)');
  }

  // Weather watcher (LUI-TSK-0088) — avisa de lluvia/tormenta (Open-Meteo) por
  // Telegram + voz Alexa, pensado para la ropa tendida. No depende de HA (la voz
  // sí: si no hay alexaAnnouncer, solo manda Telegram).
  let weatherWatcher = null;
  if (config.weather.enabled) {
    const weatherStore = createWeatherStore({ filePath: config.weather.historyPath, logger });
    weatherWatcher = createWeatherWatcher({
      logger,
      scheduler,
      notificationService,
      store: weatherStore,
      alexaAnnouncer: config.weather.alexaEnabled ? alexaAnnouncer : null,
      latitude: config.weather.latitude,
      longitude: config.weather.longitude,
      checkIntervalMs: config.weather.checkIntervalMs,
      lookaheadHours: config.weather.lookaheadHours,
      probThreshold: config.weather.probThreshold,
      precipThreshold: config.weather.precipThreshold,
      alexaTarget: config.weather.alexaTarget,
      alexaQuietStart: config.weather.alexaQuietStart,
      alexaQuietEnd: config.weather.alexaQuietEnd,
      isRestDay: haFetchStates ? createRestDayCheck(haFetchStates, config.weather.workdayEntity) : null,
      restDayQuietUntil: config.weather.alexaRestDayQuietUntil,
    });
    weatherWatcher.start();
  } else {
    logger.info('Weather watcher disabled (set WEATHER_WATCHER_ENABLED=true to enable)');
  }

  // Store de reports de descargas al NAS (LUI-TSK-0095): el endpoint
  // /api/hooks/download-report los acumula y el parte diario los incluye a las 07:30.
  const downloadReportStore = createDownloadReportStore({ filePath: config.downloads.reportsPath, logger });
  await downloadReportStore.load();

  // Salud/observabilidad de la casa: parte diario (LUI-TSK-0092) + guardián Tuya
  // (LUI-TSK-0093). Comparten fetchStates; requieren HA configurado.
  let dailyHealthReport = null;
  let tuyaGuardian = null;
  if (haFetchStates) {
    // Cuenta cuántas veces se cayó Tuya en las últimas 24h (LUI-TSK-0094): del
    // histórico de HA, transiciones de la persiana a 'unavailable'. El parte diario
    // lo resume en vez de avisar de cada recarga por Telegram (que llegaba de noche).
    const haCountTuyaOutages = async () => {
      const end = new Date();
      const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
      const url = `${config.homeAssistant.baseUrl}/api/history/period/${start.toISOString()}`
        + `?end_time=${encodeURIComponent(end.toISOString())}`
        + `&filter_entity_id=${encodeURIComponent(config.tuya.reloadEntity)}&minimal_response`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${config.homeAssistant.token}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`HA history ${res.status}`);
      const data = await res.json();
      const series = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : [];
      let outages = 0;
      let prev = null;
      for (const point of series) {
        if (point.state === 'unavailable' && prev !== 'unavailable') outages += 1;
        prev = point.state;
      }
      return outages;
    };

    if (config.health.enabled) {
      dailyHealthReport = createDailyHealthReport({
        logger,
        scheduler,
        notificationService,
        fetchStates: haFetchStates,
        fetchTuyaOutages: haCountTuyaOutages,
        fetchDownloadReports: async () => downloadReportStore.recent(),
        capabilities: moduleStatuses,
        reportHour: config.health.reportHour,
        reportMinute: config.health.reportMinute,
        config: {
          coverEntity: config.health.coverEntity,
          persianaPrefix: config.health.persianaPrefix,
          riegoValves: config.health.riegoValves,
          riegoStaleHours: config.health.riegoStaleHours,
          coverStaleHours: config.health.coverStaleHours,
          outdoorEntity: config.temperature.outdoorEntity,
          plausibleMin: config.temperature.plausibleMin,
        },
      });
      dailyHealthReport.start();
    }

    if (config.tuya.guardianEnabled) {
      const reloadTuya = async () => {
        const res = await fetch(`${config.homeAssistant.baseUrl}/api/services/homeassistant/reload_config_entry`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${config.homeAssistant.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ entity_id: config.tuya.reloadEntity }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error(`reload_config_entry ${res.status}`);
      };
      tuyaGuardian = createTuyaGuardian({
        logger,
        scheduler,
        fetchStates: haFetchStates,
        reloadTuya,
        watchedEntities: config.tuya.watchedEntities,
        staleHours: config.tuya.staleHours,
        checkIntervalMs: config.tuya.checkIntervalMs,
        minReloadGapMs: config.tuya.minReloadGapMs,
      });
      tuyaGuardian.start();
    }
  } else if (config.health.enabled || config.tuya.guardianEnabled) {
    logger.info('Daily health report / Tuya guardian enabled but Home Assistant is not configured — skipped');
  }

  // Gmail digest diario (LUI-TSK-0031 / LUI-TSK-0064). Off por defecto:
  // requiere gmailDigest, notificación y GMAIL_DIGEST_ENABLED=true.
  //
  // Modo nuevo (preferido): si en el digestConfigStore hay listLabels y/o
  // summaryLabels, el runner procesa cada etiqueta como canal LISTA y/o
  // canal RESUMEN (este último implementado en LUI-TSK-0065).
  //
  // Modo legacy: si NO hay etiquetas configuradas, cae al dispatch único
  // con GMAIL_DIGEST_QUERY (comportamiento previo).
  if (config.gmailDigest.enabled && gmailDigest && telegramNotificationChannel) {
    scheduleDailyGmailDigest({
      scheduler,
      hour: config.gmailDigest.hour,
      minute: config.gmailDigest.minute,
      logger,
      run: async () => {
        try {
          const cfg = await digestConfigStore.get();
          const hasListLabels = cfg.listLabels.length > 0;
          const hasSummaryLabels = cfg.summaryLabels.length > 0;

          if (digestRunner && hasListLabels) {
            await digestRunner.runListChannel({
              listLabels: cfg.listLabels,
              maxResults: config.gmailDigest.maxResults,
              notify: (text) => notificationService.sendNotification({ text, level: 'info' }),
            });
          }
          if (digestRunner && hasSummaryLabels) {
            await digestRunner.runSummaryChannel({
              summaryLabels: cfg.summaryLabels,
              maxResults: config.gmailDigest.maxResults,
              notify: (text) => notificationService.sendNotification({ text, level: 'info' }),
            });
          }

          // Fallback legacy si no hay etiquetas configuradas.
          if (!hasListLabels && !hasSummaryLabels) {
            await gmailDigest.dispatch({
              query: config.gmailDigest.query,
              maxResults: config.gmailDigest.maxResults,
              markAsRead: config.gmailDigest.markAsRead,
              notify: (text) => notificationService.sendNotification({ text, level: 'info' }),
            });
          }
        } catch (error) {
          logger.warn({ err: error?.message }, 'Gmail digest scheduled run failed');
        }
      },
    });
    logger.info(
      {
        hour: config.gmailDigest.hour,
        minute: config.gmailDigest.minute,
      },
      'Gmail digest scheduled',
    );
  } else if (config.gmailDigest.enabled) {
    logger.warn(
      'Gmail digest enabled but Gmail or Telegram notification channel is not configured — skipped',
    );
  }

  // Start download watcher
  downloadWatcher.start();

  // Web app (optional, off by default — bind to LAN, no auth)
  let webStop = async () => {};
  if (config.web.enabled) {
    try {
      const webApp = createWebApp({
        llmService,
        statusService,
        rulesRepository,
        urlFetcher,
        webSearch,
        homeAssistant,
        notificationService,
        prometheusClient,
        downloadClassifier,
        downloadReportStore,
        watchtowerWebhookToken: config.watchtower.webhookToken,
        aptHealthWebhookToken: config.aptHealth.webhookToken,
        logger,
        host: config.web.host,
        port: config.web.port,
      });
      const { address } = await webApp.start();
      webStop = webApp.stop;
      logger.info({ address }, 'Web app started');
    } catch (error) {
      logger.error({ err: error?.message }, 'Failed to start web app');
    }
  } else {
    logger.info('Web app disabled (set WEB_ENABLED=true to enable)');
  }

  logger.info({ name: config.assistantName }, 'Assistant ready');

  // Graceful shutdown
  const shutdown = async (signal) => {
    logger.info({ signal }, 'Shutdown signal received');
    scheduler.stopAll();
    clusterWatcher?.stop();
    temperatureWatcher?.stop();
    batteryTracker?.stop();
    dishwasherWatcher?.stop();
    weatherWatcher?.stop();
    dailyHealthReport?.stop();
    tuyaGuardian?.stop();
    await downloadWatcher.stop();
    await telegramStop();
    await webStop();
    homeAssistantStateCache?.stop();
    logger.info('Assistant stopped');
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  // Keep process alive
  process.on('uncaughtException', (error) => {
    logger.error({ err: error.message, stack: error.stack }, 'Uncaught exception');
  });

  process.on('unhandledRejection', (reason) => {
    logger.error({ reason: String(reason) }, 'Unhandled promise rejection');
  });
}

main().catch((error) => {
  // Logger may not be ready yet — use console here only
  // eslint-disable-next-line no-console
  console.error('Fatal error during startup:', error);
  process.exit(1);
});

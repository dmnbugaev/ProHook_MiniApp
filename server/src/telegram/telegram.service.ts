import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { Subject } from "rxjs";

export interface TelegramResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  web_app?: { url: string };
  url?: string;
}

export interface TelegramBotUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from?: TelegramBotUser;
    chat: { id: number; type: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    from: TelegramBotUser;
    data?: string;
    message?: {
      message_id: number;
      chat: { id: number };
      text?: string;
    };
  };
}

export interface TelegramClientOptions {
  /** Имя для логов, например «user-bot». */
  name: string;
  token: string;
  /** Long polling getUpdates (dev или приём кнопок без вебхука). */
  polling: boolean;
  allowedUpdates?: string[];
}

export interface SendResult {
  ok: boolean;
  description?: string;
}

const API_TIMEOUT_MS = 10_000;
const POLL_TIMEOUT_S = 25;
const POLL_RETRY_MS = 3000;
/** Повтор отложенных сообщений (туннель к Telegram бывает нестабилен). */
const QUEUE_RETRY_MS = 20_000;
const QUEUE_MAX_ATTEMPTS = 180; // ~1 час попыток
const QUEUE_MAX_SIZE = 200;

interface QueuedMessage {
  chatId: number | string;
  text: string;
  keyboard?: InlineKeyboardButton[][];
  attempts: number;
}

/**
 * Тонкий клиент Telegram Bot API на глобальном fetch — без SDK.
 * Создаётся по одному экземпляру на бота (см. TelegramModule):
 * бот приложения (диалоги с клиентами) и бот заявок сайта (уведомления
 * сотрудникам). Входящие апдейты публикуются в updates$; бот-логика
 * подписывается отдельно — без циклических зависимостей. Ошибки
 * Telegram не бросаются исключениями: токен и тексты в логи не попадают.
 */
@Injectable()
export class TelegramService implements OnModuleDestroy {
  readonly logger: Logger;
  readonly updates$ = new Subject<TelegramUpdate>();
  private pollAbort: AbortController | null = null;
  private pollOffset: number | undefined;
  private pollStopped = false;
  private started = false;

  constructor(readonly options: TelegramClientOptions) {
    this.logger = new Logger(`Telegram:${options.name}`);
  }

  /** Запуск после создания (вызывается фабрикой провайдера). */
  start(): this {
    if (this.started) return this;
    this.started = true;
    if (!this.options.token) {
      this.logger.warn("Токен не задан — бот отключён");
      return this;
    }
    this.startQueue();
    void this.getMe().then((me) => {
      if (me.ok && me.result?.username) {
        this.logger.log(`Подключён бот @${me.result.username}`);
      } else if (me.error_code !== 401) {
        this.logger.warn(`getMe: ${me.description}`);
      }
    });
    if (this.options.polling) void this.startPolling();
    return this;
  }

  stop(): void {
    this.pollStopped = true;
    this.pollAbort?.abort();
    if (this.queueTimer) clearInterval(this.queueTimer);
    this.updates$.complete();
  }

  onModuleDestroy(): void {
    this.stop();
  }

  /** Единая точка приёма апдейтов: вебхук и long polling. */
  dispatch(update: TelegramUpdate): void {
    this.updates$.next(update);
  }

  private async call<T>(
    method: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<TelegramResponse<T>> {
    if (!this.options.token) return { ok: false, description: "no token" };
    // Короткие повторы на сетевых сбоях: канал к Telegram (штатно —
    // SSH-туннель через myserver) бывает нестабилен секунды.
    const attempts = method === "getUpdates" ? 1 : 3;
    let response: TelegramResponse<T> = { ok: false, description: "no attempt" };
    for (let attempt = 1; attempt <= attempts; attempt++) {
      response = await this.request<T>(method, payload, signal);
      if (response.ok || !isNetworkFailure(response.description)) break;
      if (attempt < attempts) await delay(attempt * 1500);
    }
    return response;
  }

  private async request<T>(
    method: string,
    payload: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<TelegramResponse<T>> {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${this.options.token}/${method}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: signal ?? AbortSignal.timeout(API_TIMEOUT_MS),
        },
      );
      const body = (await response.json().catch(() => null)) as
        | TelegramResponse<T>
        | null;
      return body ?? { ok: false, description: "invalid json" };
    } catch (error) {
      return {
        ok: false,
        description: error instanceof Error ? error.name : "network error",
      };
    }
  }

  async sendMessage(
    chatId: number | string,
    text: string,
    options: {
      keyboard?: InlineKeyboardButton[][];
      disablePreview?: boolean;
    } = {},
  ): Promise<boolean> {
    return (await this.sendMessageDetailed(chatId, text, options)).ok;
  }

  async sendMessageDetailed(
    chatId: number | string,
    text: string,
    options: {
      keyboard?: InlineKeyboardButton[][];
      disablePreview?: boolean;
    } = {},
  ): Promise<SendResult> {
    const result = await this.call<true>("sendMessage", {
      chat_id: chatId,
      text,
      link_preview_options: { is_disabled: options.disablePreview ?? true },
      ...(options.keyboard
        ? { reply_markup: { inline_keyboard: options.keyboard } }
        : {}),
    });
    if (result.ok) return { ok: true };
    this.logger.warn(
      `sendMessage не доставлен в чат ${chatId}: ${result.description}`,
    );
    // Сетевой сбой — ставим в отложенную очередь: дойдёт, когда канал
    // до Telegram восстановится (туннель мигает минутами).
    if (isNetworkFailure(result.description) && this.queue.length < QUEUE_MAX_SIZE) {
      this.queue.push({ chatId, text, keyboard: options.keyboard, attempts: 0 });
    }
    return { ok: false, description: result.description };
  }

  private readonly queue: QueuedMessage[] = [];
  private queueTimer: NodeJS.Timeout | null = null;

  private startQueue(): void {
    if (this.queueTimer) return;
    const timer = setInterval(() => void this.flushQueue(), QUEUE_RETRY_MS);
    timer.unref?.();
    this.queueTimer = timer;
  }

  private async flushQueue(): Promise<void> {
    const pending = [...this.queue];
    if (pending.length === 0) return;
    for (const message of pending) {
      const index = this.queue.indexOf(message);
      if (index < 0) continue;
      message.attempts += 1;
      if (message.attempts > QUEUE_MAX_ATTEMPTS) {
        this.queue.splice(index, 1);
        continue;
      }
      const result = await this.call<true>("sendMessage", {
        chat_id: message.chatId,
        text: message.text,
        link_preview_options: { is_disabled: true },
        ...(message.keyboard
          ? { reply_markup: { inline_keyboard: message.keyboard } }
          : {}),
      });
      if (result.ok || !isNetworkFailure(result.description)) {
        // Доставлено (или уже неактуально — чат удалён и т.п.).
        this.queue.splice(index, 1);
        if (result.ok) {
          this.logger.log(
            `Отложенное сообщение доставлено в чат ${message.chatId} (попытка ${message.attempts})`,
          );
        }
      }
    }
  }

  async answerCallbackQuery(
    callbackQueryId: string,
    text?: string,
  ): Promise<boolean> {
    const result = await this.call<true>("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      ...(text ? { text } : {}),
    });
    return result.ok;
  }

  async getMe(): Promise<TelegramResponse<TelegramBotUser>> {
    return this.call<TelegramBotUser>("getMe", {});
  }

  private async startPolling(): Promise<void> {
    this.logger.log("Запущен long polling getUpdates");
    while (!this.pollStopped) {
      this.pollAbort = new AbortController();
      const response = await this.call<TelegramUpdate[]>(
        "getUpdates",
        {
          timeout: POLL_TIMEOUT_S,
          allowed_updates: this.options.allowedUpdates ?? [
            "message",
            "callback_query",
          ],
          ...(this.pollOffset !== undefined ? { offset: this.pollOffset } : {}),
        },
        this.pollAbort.signal,
      );
      if (this.pollStopped) return;
      if (!response.ok) {
        if (response.error_code === 409) {
          this.logger.error(
            "getUpdates: конфликт с активным вебхуком этого бота — polling остановлен. Удалите вебхук (bot:setup -- --reset) или выключите polling.",
          );
          return;
        }
        this.logger.warn(`getUpdates: ${response.description}; повтор через ${POLL_RETRY_MS / 1000}с`);
        await delay(POLL_RETRY_MS);
        continue;
      }
      for (const update of response.result ?? []) {
        this.pollOffset = update.update_id + 1;
        this.dispatch(update);
      }
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

/** Сетевой уровень (таймаут/сброс/DNS) — повтор уместен. */
function isNetworkFailure(description: string | undefined): boolean {
  return [
    "TypeError",
    "TimeoutError",
    "AbortError",
    "invalid json",
    "network error",
  ].includes(String(description ?? ""));
}

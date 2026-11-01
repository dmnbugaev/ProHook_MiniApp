import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Inject } from "@nestjs/common";
import { PromosService, type PromoDto } from "../promos/promos.service";
import { SubscribersStore } from "./subscribers.store";
import { USER_TELEGRAM } from "../telegram/telegram-tokens";
import type { TelegramClient } from "../telegram/telegram-tokens";
import { config } from "../config/env";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { watch, type FSWatcher } from "node:fs";

/**
 * Рассылка новых акций подписчикам бота. Владелец публикует акцию в
 * промо-боте сайта — через несколько минут она появляется в мини-
 * приложении, и все подписчики получают уведомление здесь. Первый
 * запуск только фиксирует текущие акции, ничего не рассылая.
 */
@Injectable()
export class PromoWatcherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PromoWatcherService.name);
  private timer: NodeJS.Timeout | null = null;
  private watcher: FSWatcher | null = null;
  private watchDebounce: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly promos: PromosService,
    private readonly subscribers: SubscribersStore,
    @Inject(USER_TELEGRAM) private readonly bot: TelegramClient,
  ) {}

  onModuleInit(): void {
    void this.check(true);
    // Мгновенная реакция: владелец отправил акцию промо-боту — сайт
    // записал файл — мы видим изменение и сразу рассылаем подписчикам.
    try {
      const file = this.promos.websitePromosFile;
      if (existsSync(resolve(file, ".."))) {
        this.watcher = watch(resolve(file, ".."), (event, filename) => {
          if (filename !== "promos.json") return;
          if (this.watchDebounce) clearTimeout(this.watchDebounce);
          this.watchDebounce = setTimeout(() => void this.check(false), 3000);
          this.watchDebounce.unref?.();
        });
      }
    } catch (error) {
      this.logger.warn(
        `fs.watch недоступен, работаю по интервалу: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    const timer = setInterval(() => void this.check(false), config.promoWatchIntervalMs);
    timer.unref?.();
    this.timer = timer;
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.watchDebounce) clearTimeout(this.watchDebounce);
    this.watcher?.close();
  }

  private get seenPath(): string {
    return resolve(process.cwd(), config.reservationsDataDir, "promo-seen.json");
  }

  private readSeen(): Set<string> {
    try {
      const parsed = JSON.parse(readFileSync(this.seenPath, "utf8")) as {
        ids?: string[];
      };
      return new Set(Array.isArray(parsed.ids) ? parsed.ids : []);
    } catch {
      return new Set();
    }
  }

  private writeSeen(ids: Set<string>): void {
    try {
      mkdirSync(resolve(this.seenPath, ".."), { recursive: true });
      writeFileSync(this.seenPath, JSON.stringify({ ids: [...ids] }));
    } catch (error) {
      this.logger.warn(
        `Не удалось сохранить список акций: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async check(initial: boolean): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const promos = this.promos.list();
      const seen = this.readSeen();
      if (seen.size === 0) {
        // Первый запуск: фиксируем текущие акции без рассылки.
        this.writeSeen(new Set(promos.map((promo) => promo.id)));
        if (promos.length > 0) {
          this.logger.log(`Зафиксированы текущие акции: ${promos.length}`);
        }
        return;
      }
      const fresh = promos.filter((promo) => !seen.has(promo.id));
      for (const id of promos.map((promo) => promo.id)) seen.add(id);
      this.writeSeen(seen);
      if (initial || fresh.length === 0) return;
      await this.broadcast(fresh.slice(0, 3));
    } catch (error) {
      this.logger.error(
        `Проверка акций не удалась: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }

  private async broadcast(promos: PromoDto[]): Promise<void> {
    const subscribers = await this.subscribers.all();
    if (subscribers.length === 0) return;
    this.logger.log(
      `Новые акции (${promos.length}) → рассылка ${subscribers.length} подписчикам`,
    );
    const stale = new Set<number>();
    for (const promo of promos) {
      const text = [
        "🔥 Новая акция ПроХук!",
        "",
        promo.title,
        ...(promo.text ? ["", promo.text] : []),
        "",
        "Полный список акций — в приложении.",
      ].join("\n");
      const keyboard = config.webappUrl
        ? [[{ text: "🛍 Открыть приложение", web_app: { url: config.webappUrl } }]]
        : undefined;
      await Promise.all(
        subscribers.map(async (chatId) => {
          const result = await this.bot.sendMessageDetailed(chatId, text, {
            keyboard,
          });
          if (!result.ok && isStaleSubscriber(result.description)) {
            stale.add(chatId);
          }
        }),
      );
    }
    for (const chatId of stale) {
      await this.subscribers.remove(chatId);
    }
    if (stale.size > 0) {
      this.logger.log(`Удалено подписчиков, заблокировавших бота: ${stale.size}`);
    }
  }
}

/** Пользователь удалил чат или заблокировал бота — подписка неактуальна. */
function isStaleSubscriber(description: string | undefined): boolean {
  const value = (description ?? "").toLowerCase();
  return (
    value.includes("blocked") ||
    value.includes("deactivated") ||
    value.includes("not found")
  );
}

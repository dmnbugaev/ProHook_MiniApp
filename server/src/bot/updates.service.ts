import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Subscription } from "rxjs";
import type { TelegramUpdate } from "../telegram/telegram.service";
import type { TelegramClient } from "../telegram/telegram-tokens";
import { STAFF_TELEGRAM, USER_TELEGRAM } from "../telegram/telegram-tokens";
import { ReservationsService } from "../reservations/reservations.service";
import { buildUserOrdersList } from "../reservations/reservations.telegram";
import { CatalogService } from "../catalog/catalog.service";
import { PromosService, type PromoDto } from "../promos/promos.service";
import { SubscribersStore } from "./subscribers.store";
import { config } from "../config/env";
import { plain } from "../common/phone";
import type { StaffAction } from "../reservations/reservations.types";

const STAFF_ACTIONS: ReadonlySet<string> = new Set<StaffAction>([
  "ready",
  "completed",
  "rejected",
]);

/**
 * Логика бота приложения @prohook_app_bot — витрина и диалог с
 * клиентами: приветствие с кнопкой мини-приложения, акции с подпиской,
 * заявки со статусами. Кнопки статусов заявок приходят от бота сайта
 * (STAFF_TELEGRAM) и обрабатываются здесь же.
 */
@Injectable()
export class UpdatesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(UpdatesService.name);
  private subscriptions: Subscription[] = [];

  constructor(
    @Inject(USER_TELEGRAM) private readonly bot: TelegramClient,
    @Inject(STAFF_TELEGRAM) private readonly staffBot: TelegramClient,
    private readonly reservations: ReservationsService,
    private readonly catalog: CatalogService,
    private readonly promos: PromosService,
    private readonly subscribers: SubscribersStore,
  ) {}

  onModuleInit(): void {
    this.subscriptions.push(
      this.bot.updates$.subscribe({
        next: (update) => void this.handleUserUpdate(update),
        error: (error) => this.logStreamError(error),
      }),
      this.staffBot.updates$.subscribe({
        next: (update) => void this.handleStaffUpdate(update),
        error: (error) => this.logStreamError(error),
      }),
    );
  }

  onModuleDestroy(): void {
    for (const subscription of this.subscriptions) subscription.unsubscribe();
  }

  private logStreamError(error: unknown): void {
    this.logger.error(
      `Ошибка потока апдейтов: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  private async handleUserUpdate(update: TelegramUpdate): Promise<void> {
    try {
      if (update.callback_query) {
        await this.handleUserCallback(update.callback_query);
        return;
      }
      const message = update.message;
      if (!message?.text || !message.from) return;
      await this.handleMessage(message.chat.id, message.from.id, message.from.first_name, message.text);
    } catch (error) {
      this.logger.error(
        `Ошибка обработки апдейта ${update.update_id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async handleStaffUpdate(update: TelegramUpdate): Promise<void> {
    try {
      const callback = update.callback_query;
      if (callback?.data?.startsWith("res:")) {
        await this.handleStaffCallback(callback);
      }
    } catch (error) {
      this.logger.error(
        `Ошибка обработки апдейта ${update.update_id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  // ---------------------------------------------------------------- Команды

  private async handleMessage(
    chatId: number,
    fromId: number,
    firstName: string | undefined,
    text: string,
  ): Promise<void> {
    const trimmed = text.trim();
    // /start@prohook_app_bot → /start
    const command = trimmed.split(/\s+/)[0].split("@")[0].toLowerCase();

    switch (command) {
      case "/start":
        await this.sendWelcome(chatId, firstName);
        return;
      case "/help":
        await this.sendHelp(chatId);
        return;
      case "/promo":
      case "/promos":
      case "/акции":
        await this.sendPromos(chatId);
        return;
      case "/orders":
      case "/order":
      case "/заявки":
        await this.sendOrders(chatId, fromId);
        return;
      default:
        if (command.startsWith("/")) {
          await this.bot.sendMessage(
            chatId,
            "Не знаю такую команду. Список — /help",
          );
          return;
        }
        await this.bot.sendMessage(
          chatId,
          [
            "Я передаю сообщения сотрудникам только по заявкам на резерв 📝",
            "",
            "Каталог, цены и наличие — в приложении, кнопкой ниже.",
            "Мои заявки — /orders · Акции — /promo",
          ].join("\n"),
          this.webappKeyboard(),
        );
    }
  }

  private webappKeyboard() {
    if (!config.webappUrl) return {};
    return {
      keyboard: [
        [{ text: "🛍 Открыть ПроХук", web_app: { url: config.webappUrl } }],
      ],
    };
  }

  private async sendWelcome(chatId: number, firstName?: string): Promise<void> {
    const meta = this.catalog.meta();
    const products = meta.productsTotal.toLocaleString("ru-RU");
    const stores = meta.stores.length;
    const promos = this.promos.list().length;
    const name = firstName ? `, ${plain(firstName)}` : "";
    const text = [
      `Привет${name}! 👋`,
      "",
      "ПроХук — сеть магазинов для взрослых ценителей пара и вкуса.",
      `${stores} точек в Саратове, Энгельсе и Москве.`,
      "",
      "В приложении:",
      `🛍 Каталог — ${products} товаров с ценами и наличием по магазинам`,
      "📝 Резерв — соберите список, и мы отложим его к вашему визиту",
      promos > 0 ? `🔥 Акции — сейчас активных предложений: ${promos}` : "🔥 Акции — свежие предложения сети",
      "",
      "Заявка на статус приходит прямо в этот чат.",
      "Продажа только в магазинах после проверки возраста · 18+",
    ].join("\n");
    const keyboard = [];
    if (config.webappUrl) {
      keyboard.push([
        { text: "🛍 Открыть каталог", web_app: { url: config.webappUrl } },
      ]);
    }
    keyboard.push([
      { text: "🔥 Акции", callback_data: "cmd:promo" },
      { text: "📝 Мои заявки", callback_data: "cmd:orders" },
    ]);
    const subscribed = await this.subscribers.has(chatId);
    keyboard.push([
      subscribed
        ? { text: "🔕 Уведомления об акциях: вкл", callback_data: "sub:off" }
        : { text: "🔔 Уведомления об акциях", callback_data: "sub:on" },
    ]);
    await this.bot.sendMessage(chatId, text, { keyboard });
  }

  private async sendHelp(chatId: number): Promise<void> {
    await this.bot.sendMessage(
      chatId,
      [
        "ПроХук — официальный бот сети и мини-приложение.",
        "",
        "🛍 Каталог и резерв — главное меню или /start",
        "🔥 Акции — /promo (можно подписаться на уведомления)",
        "📝 Мои заявки и статусы — /orders",
        "",
        "Как сделать резерв:",
        "1) Откройте каталог и выберите магазин",
        "2) Добавьте товары в список",
        "3) Отправьте заявку — сотрудники соберут её, а статус придёт сюда",
        "",
        "Вопросы по заказу — телефон сети " +
          (this.catalog.meta().content.contacts.phone || "") +
          ".",
        "Продажа, проверка возраста и оплата — только в магазине · 18+",
      ].join("\n"),
      this.webappKeyboard(),
    );
  }

  private async sendPromos(chatId: number): Promise<void> {
    const promos = this.promos.list().slice(0, 5);
    if (promos.length === 0) {
      await this.bot.sendMessage(
        chatId,
        [
          "Пока активных акций нет.",
          "",
          "Подпишитесь уведомлением ниже — напишем, как только появится новая 🔥",
        ].join("\n"),
      );
      return;
    }
    const keyboard = [];
    if (config.webappUrl) {
      keyboard.push([
        { text: "🛍 Открыть приложение", web_app: { url: config.webappUrl } },
      ]);
    }
    const subscribed = await this.subscribers.has(chatId);
    keyboard.push([
      subscribed
        ? { text: "🔕 Отписаться от акций", callback_data: "sub:off" }
        : { text: "🔔 Присылать новые акции", callback_data: "sub:on" },
    ]);
    await this.bot.sendMessage(
      chatId,
      formatPromos(promos, this.catalog.meta().content.contacts.phone),
      { keyboard },
    );
  }

  private async sendOrders(chatId: number, fromId: number): Promise<void> {
    const items = await this.reservations.listForUser(fromId, 10);
    await this.bot.sendMessage(chatId, buildUserOrdersList(items));
  }

  // ------------------------------------------------------- Callback-кнопки

  private async handleUserCallback(
    callback: NonNullable<TelegramUpdate["callback_query"]>,
  ): Promise<void> {
    const data = callback.data ?? "";
    const chatId = callback.message?.chat.id ?? callback.from.id;

    if (data === "cmd:promo") {
      await this.bot.answerCallbackQuery(callback.id);
      await this.sendPromos(chatId);
      return;
    }
    if (data === "cmd:orders") {
      await this.bot.answerCallbackQuery(callback.id);
      await this.sendOrders(chatId, callback.from.id);
      return;
    }
    if (data === "sub:on" || data === "sub:off") {
      if (data === "sub:on") {
        await this.subscribers.add(callback.from.id);
        await this.bot.answerCallbackQuery(callback.id, "Готово! Будем писать о новых акциях 🔥");
      } else {
        await this.subscribers.remove(callback.from.id);
        await this.bot.answerCallbackQuery(callback.id, "Уведомления об акциях выключены");
      }
      return;
    }
    if (data.startsWith("resu:")) {
      const [, publicId] = data.split(":");
      const result = await this.reservations.cancelByUser(
        publicId,
        callback.from.id,
      );
      await this.bot.answerCallbackQuery(callback.id, result.message);
      return;
    }
    await this.bot.answerCallbackQuery(callback.id);
  }

  /** Кнопки «Готов/Выдан/Отклонить» под заявкой в чате сотрудников. */
  private async handleStaffCallback(
    callback: NonNullable<TelegramUpdate["callback_query"]>,
  ): Promise<void> {
    const [, publicId, action] = (callback.data ?? "").split(":");
    const chatId = callback.message?.chat.id;
    if (!chatId || !STAFF_ACTIONS.has(action)) {
      await this.staffBot.answerCallbackQuery(callback.id, "Неизвестное действие");
      return;
    }
    const staffIds = config.telegramStaffChatIds.map(Number);
    if (!staffIds.includes(chatId)) {
      await this.staffBot.answerCallbackQuery(
        callback.id,
        "Недоступно: вы не в списке сотрудников",
      );
      return;
    }
    const result = await this.reservations.applyStaffAction(
      publicId,
      action as StaffAction,
    );
    await this.staffBot.answerCallbackQuery(callback.id, result.message);
  }
}

function formatPromos(promos: PromoDto[], phone: string): string {
  const blocks = promos.map((promo, index) => {
    const badge = promo.badge ? `${promo.badge} · ` : "";
    return [
      `${index + 1}. ${badge}${promo.title}`,
      ...(promo.text ? [promo.text] : []),
    ].join("\n");
  });
  return [
    "🔥 Акции ПроХук",
    "",
    ...blocks.map((block) => `${block}\n`),
    "Подробнее и товары по акциям — в приложении.",
    ...(phone ? [`Вопросы: ${phone}`] : []),
  ].join("\n");
}

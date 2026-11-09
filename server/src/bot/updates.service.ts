import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Subscription } from "rxjs";
import type {
  InlineKeyboardButton,
  TelegramUpdate,
} from "../telegram/telegram.service";
import type { TelegramClient } from "../telegram/telegram-tokens";
import { STAFF_TELEGRAM, USER_TELEGRAM } from "../telegram/telegram-tokens";
import { ReservationsService } from "../reservations/reservations.service";
import { buildUserOrdersList } from "../reservations/reservations.telegram";
import { CatalogService } from "../catalog/catalog.service";
import { PromosService, type PromoDto } from "../promos/promos.service";
import { SubscribersStore } from "./subscribers.store";
import { config } from "../config/env";
import { plain } from "../common/phone";
import { escapeHtml } from "../common/markup";
import type { StaffAction } from "../reservations/reservations.types";

const STAFF_ACTIONS: ReadonlySet<string> = new Set<StaffAction>([
  "ready",
  "completed",
  "rejected",
]);

/** Экраны бота: каждый — текст + кнопки, навигация правкой сообщения. */
type Screen = "start" | "new" | "promo" | "orders" | "stores" | "help";

interface RenderedScreen {
  text: string;
  keyboard: InlineKeyboardButton[][];
  /** Тексты с разметкой отправляются как HTML. */
  parseMode?: boolean;
}

/** Строка для HTML-сообщения: чистка управляющих символов + экранирование. */
function esc(value: string): string {
  return escapeHtml(plain(value));
}

/**
 * Логика бота приложения @prohook_app_bot — витрина и диалог с
 * клиентами. Управление полностью кнопочное: сквозное меню (каталог,
 * новинки, акции, заявки, магазины) доступно из любого экрана; нажатия
 * кнопок меню правят то же сообщение, не засоряя чат. Подписка на
 * уведомления об акциях — кнопкой на экранах «Старт» и «Акции»
 * (рассылку ведёт PromoWatcherService). Кнопки статусов заявок
 * приходят от бота сайта (STAFF_TELEGRAM) и обрабатываются здесь же.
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
        await this.showScreen(chatId, fromId, "start", firstName);
        return;
      case "/help":
        await this.showScreen(chatId, fromId, "help");
        return;
      case "/promo":
      case "/promos":
      case "/акции":
        await this.showScreen(chatId, fromId, "promo");
        return;
      case "/new":
      case "/новинки":
        await this.showScreen(chatId, fromId, "new");
        return;
      case "/stores":
      case "/магазины":
        await this.showScreen(chatId, fromId, "stores");
        return;
      case "/orders":
      case "/order":
      case "/заявки":
        await this.showScreen(chatId, fromId, "orders");
        return;
      default:
        if (command.startsWith("/")) {
          await this.bot.sendMessage(
            chatId,
            "Не знаю такую команду — пользуйтесь кнопками ниже 👇",
            { keyboard: this.menuKeyboard() },
          );
          return;
        }
        await this.bot.sendMessage(
          chatId,
          [
            "Я передаю сообщения сотрудникам только по заявкам на резерв 📝",
            "",
            "Каталог, цены и наличие — в приложении, кнопкой ниже.",
          ].join("\n"),
          { keyboard: this.menuKeyboard() },
        );
    }
  }

  /** Отправка экрана новым сообщением (команды и вход в бот). */
  private async showScreen(
    chatId: number,
    userId: number,
    screen: Screen,
    firstName?: string,
  ): Promise<void> {
    const rendered = await this.renderScreen(screen, chatId, userId, firstName);
    await this.bot.sendMessage(chatId, rendered.text, {
      keyboard: rendered.keyboard,
      parseMode: rendered.parseMode,
    });
  }

  // ---------------------------------------------------------------- Экраны

  /** Сквозное меню кнопок — из любого экрана бота. */
  private menuKeyboard(): InlineKeyboardButton[][] {
    const rows: InlineKeyboardButton[][] = [];
    if (config.webappUrl) {
      rows.push([{ text: "🛍 Каталог", web_app: { url: config.webappUrl } }]);
    }
    rows.push([
      { text: "🆕 Новинки", callback_data: "menu:new" },
      { text: "🔥 Акции", callback_data: "menu:promo" },
    ]);
    rows.push([
      { text: "📝 Мои заявки", callback_data: "menu:orders" },
      { text: "🏪 Магазины", callback_data: "menu:stores" },
    ]);
    return rows;
  }

  /** Кнопка подписки на уведомления об акциях (экран знает о себе). */
  private async subscribeRow(
    chatId: number,
    screen: Screen,
  ): Promise<InlineKeyboardButton[]> {
    const subscribed = await this.subscribers.has(chatId);
    const labels =
      screen === "promo"
        ? { on: "🔔 Присылать новые акции", off: "🔕 Отписаться от акций" }
        : { on: "🔔 Уведомления об акциях", off: "🔕 Уведомления об акциях: вкл" };
    return [
      {
        text: subscribed ? labels.off : labels.on,
        callback_data: `sub:${subscribed ? "off" : "on"}:${screen}`,
      },
    ];
  }

  private productRows(
    items: { name: string; slug: string }[],
    icon: string,
  ): InlineKeyboardButton[][] {
    if (!config.webappUrl) return [];
    return items.map((item) => [
      {
        text: `${icon} ${trimButton(item.name)}`,
        web_app: { url: `${config.webappUrl}#/product/${item.slug}` },
      },
    ]);
  }

  private async renderScreen(
    screen: Screen,
    chatId: number,
    userId: number,
    firstName?: string,
  ): Promise<RenderedScreen> {
    const meta = this.catalog.meta();
    const promos = this.promos.list().length;

    switch (screen) {
      case "start": {
        const name = firstName ? `, ${plain(firstName)}` : "";
        const text = [
          `Привет${esc(name)}! 👋`,
          "",
          "<b>ПроХук — сеть магазинов для взрослых ценителей пара и вкуса.</b>",
          `${meta.stores.length} ${plural(meta.stores.length, "точка", "точки", "точек")} — ${esc(joinCities(meta.cities.map((city) => city.name)))}.`,
          "",
          "В приложении:",
          `🛍 Каталог — ${meta.productsTotal.toLocaleString("ru-RU")} товаров с ценами и наличием по магазинам`,
          "📝 Резерв — соберите корзину, и мы отложим её к вашему визиту",
          promos > 0 ? `🔥 Акции — сейчас активных предложений: ${promos}` : "🆕 Новинки — свежие поступления сети",
          "",
          "Статус заявки приходит прямо в этот чат.",
          "Продажа только в магазинах после проверки возраста · 18+",
        ].join("\n");
        const keyboard: InlineKeyboardButton[][] = [];
        if (config.webappUrl) {
          keyboard.push([
            { text: "🛍 Открыть каталог", web_app: { url: config.webappUrl } },
          ]);
          // Витринная тройка: фото + наличие — сразу к карточке товара.
          const top = this.catalog.query({ limit: 3, sort: "popular" }).items;
          keyboard.push(...this.productRows(top, "🔥"));
        }
        keyboard.push(await this.subscribeRow(chatId, "start"));
        keyboard.push(...this.menuKeyboard());
        return { text, keyboard, parseMode: true };
      }

      case "new": {
        const newest = this.catalog.query({ limit: 5, sort: "newest" }).items;
        const text = [
          "🆕 <b>Новинки каталога</b>",
          "",
          "Свежие поступления сети — цены и наличие в карточке товара:",
        ].join("\n");
        return {
          text,
          keyboard: [...this.productRows(newest, "•"), ...this.menuKeyboard()],
          parseMode: true,
        };
      }

      case "promo": {
        const list = this.promos.list().slice(0, 5);
        const text = formatPromos(list, meta.content.contacts.phone);
        const keyboard: InlineKeyboardButton[][] = [];
        if (config.webappUrl && list.length > 0) {
          keyboard.push([
            { text: "🛍 Открыть приложение", web_app: { url: config.webappUrl } },
          ]);
        }
        keyboard.push(await this.subscribeRow(chatId, "promo"));
        keyboard.push(...this.menuKeyboard());
        return { text, keyboard, parseMode: true };
      }

      case "orders": {
        const items = await this.reservations.listForUser(userId, 10);
        const text = buildUserOrdersList(items);
        const keyboard: InlineKeyboardButton[][] = [];
        // Кнопка отмены под каждой активной заявкой.
        for (const reservation of items) {
          if (reservation.status !== "PENDING" && reservation.status !== "READY") {
            continue;
          }
          keyboard.push([
            {
              text: `🗑 Отменить ${reservation.publicId}`,
              callback_data: `resu:${reservation.publicId}:cancel`,
            },
          ]);
        }
        keyboard.push(...this.menuKeyboard());
        return { text, keyboard };
      }

      case "stores": {
        return { text: this.storesText(), keyboard: this.menuKeyboard(), parseMode: true };
      }

      case "help":
      default: {
        const phone = meta.content.contacts.phone;
        const text = [
          "ℹ️ <b>Чем могу помочь</b>",
          "",
          "🛍 Каталог — все товары, цены и наличие",
          "🆕 Новинки — свежие поступления",
          "🔥 Акции — предложения сети (можно подписаться на уведомления)",
          "📝 Мои заявки — статусы и отмена",
          "🏪 Магазины — адреса точек",
          "",
          "<b>Как сделать резерв</b>",
          "1) Откройте каталог и выберите магазин",
          "2) Добавьте товары в корзину",
          "3) Отправьте заявку — статус придёт в этот чат",
          "",
          ...(phone ? [`Вопросы по заказу: ${esc(phone)}`, ""] : []),
          "Продажа, проверка возраста и оплата — только в магазине · 18+",
        ].join("\n");
        return { text, keyboard: this.menuKeyboard(), parseMode: true };
      }
    }
  }

  /** Адреса точек по городам (часы у сети общие). */
  private storesText(): string {
    const meta = this.catalog.meta();
    const lines = ["🏪 <b>Магазины сети «ПроХук»</b>", ""];
    for (const city of meta.cities) {
      const stores = meta.stores.filter((store) => store.cityId === city.id);
      if (stores.length === 0) continue;
      lines.push(`<b>${esc(city.name)}</b>`);
      for (const store of stores) {
        lines.push(
          `• ${esc(store.name)}${store.address ? `, ${esc(store.address)}` : ""}`,
        );
      }
      lines.push("");
    }
    const hours = meta.stores[0]?.hours;
    if (hours) lines.push(`🕒 Часы работы всех точек: ${esc(hours)}.`);
    lines.push("Точную цену и наличие смотрите в каталоге с выбранной точкой.");
    return lines.join("\n");
  }

  // ------------------------------------------------------- Callback-кнопки

  /** Экран новым сообщением, а если возможно — правкой существующего. */
  private async sendOrEdit(
    chatId: number,
    messageId: number | undefined,
    rendered: RenderedScreen,
  ): Promise<void> {
    const edited = messageId
      ? await this.bot.editMessageText(chatId, messageId, rendered.text, {
          keyboard: rendered.keyboard,
          parseMode: rendered.parseMode,
        })
      : false;
    // Сообщение слишком старое или удалено — присылаем новое.
    if (!edited) {
      await this.bot.sendMessage(chatId, rendered.text, {
        keyboard: rendered.keyboard,
        parseMode: rendered.parseMode,
      });
    }
  }

  private async handleUserCallback(
    callback: NonNullable<TelegramUpdate["callback_query"]>,
  ): Promise<void> {
    const data = callback.data ?? "";
    const chatId = callback.message?.chat.id ?? callback.from.id;
    const messageId = callback.message?.message_id;

    // Навигация по меню: правим то же сообщение — чат остаётся чистым.
    const menuMatch = /^(?:menu|cmd):(start|new|promo|orders|stores|help)$/.exec(data);
    if (menuMatch) {
      await this.bot.answerCallbackQuery(callback.id);
      const screen = menuMatch[1] as Screen;
      const rendered = await this.renderScreen(
        screen,
        chatId,
        callback.from.id,
        callback.from.first_name,
      );
      await this.sendOrEdit(chatId, messageId, rendered);
      return;
    }
    // Подписка на акции: переключаем и перерисовываем тот же экран,
    // чтобы кнопка сразу показывала новое состояние.
    const subMatch = /^sub:(on|off)(?::(start|promo))?$/.exec(data);
    if (subMatch) {
      const [, action, screen] = subMatch;
      if (action === "on") {
        await this.subscribers.add(callback.from.id);
      } else {
        await this.subscribers.remove(callback.from.id);
      }
      await this.bot.answerCallbackQuery(
        callback.id,
        action === "on"
          ? "Готово! Будем писать о новых акциях 🔥"
          : "Уведомления об акциях выключены",
      );
      if (screen) {
        const rendered = await this.renderScreen(
          screen as Screen,
          chatId,
          callback.from.id,
          callback.from.first_name,
        );
        await this.sendOrEdit(chatId, messageId, rendered);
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

/** «17 точка/точки/точек» — города и числа в текстах бота из данных. */
function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}

/** «Саратов, Энгельс и Москва», «Саратов и Энгельс». */
function joinCities(cities: string[]): string {
  if (cities.length <= 1) return cities[0] ?? "вашем городе";
  return `${cities.slice(0, -1).join(", ")} и ${cities[cities.length - 1]}`;
}

/** Подпись кнопки товара — без переноса строки, до 36 символов. */
function trimButton(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  return clean.length > 36 ? `${clean.slice(0, 35)}…` : clean;
}

/** Акции: аккуратные карточки с разделителями и выделенными заголовками. */
function formatPromos(promos: PromoDto[], phone: string): string {
  if (promos.length === 0) {
    return [
      "🔥 <b>Акции ПроХук</b>",
      "",
      "Пока активных акций нет.",
      "Подпишитесь уведомлением ниже — напишем, как только появится новая 🔥",
    ].join("\n");
  }
  const blocks = promos.map((promo) =>
    [
      "──────────────",
      promo.badge ? `🏷 <b>${esc(promo.badge)}</b>` : "",
      `<b>${esc(promo.title)}</b>`,
      ...(promo.text ? [esc(promo.text)] : []),
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return [
    "🔥 <b>Акции ПроХук</b>",
    "",
    ...blocks.map((block) => `${block}\n`),
    "Подробнее и товары по акциям — в приложении 👇",
    ...(phone ? [`Вопросы: ${esc(phone)}`] : []),
  ].join("\n");
}

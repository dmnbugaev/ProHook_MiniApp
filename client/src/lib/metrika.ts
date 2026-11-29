/**
 * Счётчик Яндекс Метрики сети «ПроХук» — тот же 113582832, что на основном
 * сайте и лендинге. Один счётчик на прохук.рф и все его поддомены; Метрика
 * ставит идентификатор посетителя на .прохук.рф.
 *
 * Специфика Mini App:
 * - согласие — в localStorage (ключ `prohook-mini-consent`): приложение
 *   живёт в webview/iframe Telegram, где сторонние cookie ненадёжны, а
 *   «домена согласия» у него нет;
 * - до первого перехода роутера в location.href лежит хеш #tgWebAppData
 *   (подписанная initData с id и именем пользователя Telegram) — счётчик
 *   инициализируется только после router.isReady(), чтобы Метрика не
 *   получила этот URL; в init не передаются url/referrer (тег возьмёт
 *   уже очищенный адрес сам);
 * - Вебвизор и аналитика форм выключены: в поля формы резерва посетитель
 *   вводит имя и телефон — их записи быть не должно; события приложения
 *   (app_open и т.п.) остаются в собственной аналитике (lib/events.ts).
 */
import type { Router } from "vue-router";
import {
  METRIKA_COUNTER_ID,
  METRIKA_HOST,
  resolveMetrika,
} from "../config/metrika";

const CONSENT_KEY = "prohook-mini-consent";
const COUNTER_ID_NUMBER = Number(METRIKA_COUNTER_ID);
const TAG_SRC = `${METRIKA_HOST}/metrika/tag.js?id=${METRIKA_COUNTER_ID}`;

/** Очередь официального загрузчика: ym.a = [[id, method, ...args], ...]. */
interface Ym {
  (...args: unknown[]): void;
  a?: unknown[][];
  l?: number;
}

/** Решение согласия, хранится в localStorage (без версии — одна категория). */
export interface ConsentDecision {
  analytics: boolean;
  ts: number;
}

export function readConsent(): ConsentDecision | null {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as unknown;
    if (
      typeof value !== "object" ||
      value === null ||
      typeof (value as { analytics?: unknown }).analytics !== "boolean"
    )
      return null;
    const decision = value as ConsentDecision;
    return {
      analytics: decision.analytics,
      ts:
        typeof decision.ts === "number" && Number.isFinite(decision.ts)
          ? decision.ts
          : 0,
    };
  } catch {
    return null;
  }
}

export function writeConsent(analytics: boolean): void {
  try {
    localStorage.setItem(
      CONSENT_KEY,
      JSON.stringify({ analytics, ts: Date.now() } satisfies ConsentDecision),
    );
  } catch {
    // localStorage недоступен (приватный режим) — решение не сохранится,
    // баннер будет показан при следующем открытии.
  }
}

/**
 * Отзыв согласия: счётчик не имеет документированного способа остановки —
 * снимаем решение и перезагружаем страницу; после перезагрузки баннер
 * показан заново, счётчик не подключается.
 */
export function revokeConsent(): void {
  try {
    localStorage.removeItem(CONSENT_KEY);
  } catch {
    // приватный режим — перезагрузка всё равно сбросит состояние
  }
  window.location.reload();
}

export function isCounterAllowed(): boolean {
  return readConsent()?.analytics === true;
}

/** Подключён ли счётчик (window.ym с очередью инициализации). */
export function counterActive(): boolean {
  const ym = (window as unknown as { ym?: Ym }).ym;
  return Boolean(ym?.a?.length);
}

/**
 * Инициализация счётчика: вызывается один раз после router.isReady()
 * (location уже без Telegram-данных). Согласие проверяется внутри.
 */
export function initCounter(router: Router): void {
  // Двойное условие: окружение (prod на публичном домене; VITE_METRIKA_ENABLED
  // = 0 запрещает всегда, = 1 разрешает всегда) и согласие посетителя.
  const enabled = resolveMetrika({
    setting: import.meta.env.VITE_METRIKA_ENABLED,
    prod: import.meta.env.PROD,
    hostname: window.location.hostname,
  });
  if (!enabled || !isCounterAllowed() || (window as { ym?: unknown }).ym) return;
  const host = window as unknown as { ym?: Ym };
  if (!host.ym) {
    const queue: unknown[][] = [];
    const ym: Ym = (...args: unknown[]) => {
      queue.push(args);
    };
    ym.a = queue;
    host.ym = ym;
  }
  host.ym.l = Date.now();
  if (!Array.from(document.scripts).some((script) => script.src === TAG_SRC)) {
    const firstScript = document.getElementsByTagName("script")[0];
    const script = document.createElement("script");
    script.async = true;
    script.src = TAG_SRC;
    if (firstScript?.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  }
  // Без url/referrer: тег берёт текущий location — к этому моменту хеш
  // tgWebAppData уже срезан роутером.
  const ym = host.ym;
  if (!ym) return;
  ym(COUNTER_ID_NUMBER, "init", {
    // Вебвизор и аналитика форм выключены: в формах имя и телефон.
    clickmap: true,
    accurateTrackBounce: true,
    trackLinks: true,
    defer: true,
  });  // SPA-навигация (hash-роутер): хит после смены маршрута.
  router.afterEach(() => {
    ym(COUNTER_ID_NUMBER, "hit", cleanUrl());
  });
}

/** URL без данных Telegram: pathname+search+hash роутера. */
function cleanUrl(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

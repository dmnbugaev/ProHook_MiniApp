/**
 * Счётчик Яндекс Метрики сети «ПроХук» — тот же номер, что на основном
 * сайте (ProHook_WebSite/shared/analytics/metrika.ts) и лендинге
 * (ProHook_Landing/app/config/metrika.ts).
 *
 * Один счётчик на прохук.рф и все его поддомены; Метрика ставит
 * идентификатор посетителя на .прохук.рф. Загрузка тега требует
 * mc.yandex.ru в CSP страницы (для прод-nginx — правка конфига server'а).
 */

export const METRIKA_COUNTER_ID = "113582832";
export const METRIKA_HOST = "https://mc.yandex.ru";

export type MetrikaMode = "auto" | "0" | "1";

export interface MetrikaDecisionInput {
  /** VITE_METRIKA_ENABLED: auto | 0 | 1. */
  setting: string | undefined;
  /** Production-сборка (import.meta.env.PROD). */
  prod: boolean;
  /** Хост страницы. */
  hostname: string;
}

const LOOPBACK_IPV4 = /^127(?:\.\d{1,3}){3}$/;

/** Локальный хост (dev-сервер, локальная сборка, localhost и его поддомены). */
export function isLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    LOOPBACK_IPV4.test(host)
  );
}

/**
 * Решение о загрузке не привязано к домену: счётчик одинаково работает на
 * корневом домене и на любом его поддомене. Согласие посетителя — отдельное
 * условие (lib/metrika.ts).
 */
export function resolveMetrika(input: MetrikaDecisionInput): boolean {
  const setting = (input.setting ?? "auto").trim() as MetrikaMode;
  if (setting === "1") return true;
  if (setting === "0") return false;
  // auto: только production-сборка на публичном домене — dev-сервер и
  // локальный preview данных в счётчик не отправляют.
  return input.prod && !isLocalHostname(input.hostname);
}

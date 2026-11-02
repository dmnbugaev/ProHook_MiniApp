import { createHmac, timingSafeEqual } from "node:crypto";

export interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
}

export interface ParsedInitData {
  user: TelegramWebAppUser | null;
  authDate: number;
  queryId: string | null;
}

/** Почему initData отвергнут — для журнала (без секретов). */
export type InitDataReject =
  | "empty"
  | "parse"
  | "no-hash"
  | "hash-mismatch"
  | "bad-auth-date"
  | "expired";

export interface InitDataResult {
  data: ParsedInitData | null;
  reject?: InitDataReject;
  /** Ключи полей (не значения) и auth_date — только для диагностики. */
  debug?: { keys: string[]; authDate: number; ageSec: number };
}

/**
 * Проверка подписи initData из Telegram WebApp по официальному алгоритму:
 * secret = HMAC_SHA256(botToken, "WebAppData"),
 * hash  = HMAC_SHA256(secret, dataCheckString), где dataCheckString —
 * все поля, кроме hash, отсортированные по ключу и склеенные через \n.
 * На практике встречаются варианты и без signature — принимаем оба,
 * каждый остаётся полноценной HMAC-проверкой секрета бота.
 */
export function parseInitData(
  initData: string,
  botToken: string,
  maxAgeHours: number,
): InitDataResult {
  if (!initData || !botToken) return { data: null, reject: "empty" };
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return { data: null, reject: "parse" };
  }
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    return { data: null, reject: "no-hash" };
  }

  const fields = [...params.entries()];
  const debug: InitDataResult["debug"] = {
    keys: fields.map(([key]) => key).sort(),
    authDate: Number(params.get("auth_date") ?? 0) || 0,
    ageSec: 0,
  };

  // Второй способ декодирования: '+' — литеральный символ (base64
  // signature содержит плюсы; часть клиентов шлёт их без кодирования,
  // а form-декодер превращает их в пробелы и ломает подпись).
  const literalFields: [string, string][] = [];
  for (const pair of initData.split("&")) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const key = safeDecode(pair.slice(0, eq));
    if (key === "hash") continue;
    literalFields.push([key, safeDecode(pair.slice(eq + 1))]);
  }

  const sortFields = (list: [string, string][]) =>
    [...list]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => `${key}=${value}`)
      .join("\n");

  const secret = createHmac("sha256", botToken).update("WebAppData").digest();
  const verify = (checkString: string): boolean => {
    const computed = createHmac("sha256", secret)
      .update(checkString)
      .digest("hex");
    const a = Buffer.from(computed, "hex");
    const b = Buffer.from(receivedHash.toLowerCase(), "hex");
    return a.length === b.length && timingSafeEqual(a, b);
  };

  const formFields = fields.filter(([key]) => key !== "hash");
  // SDK Telegram декодирует #tgWebAppData с заменой '+' на пробел
  // (urlSafeDecode), поэтому base64-signature с литеральными плюсами
  // приходит с пробелами вместо них — и подпись не сходится, хотя
  // клиент подлинный. Восстанавливаем плюсы и проверяем ещё раз:
  // в signature (base64 — пробелов там быть не может), а на крайний
  // случай и во всех полях. Каждый вариант — полноценная HMAC-проверка,
  // количества вариантов она не ослабляет.
  const restorePlus = (list: [string, string][], onlySignature: boolean) =>
    list.map(([key, value]) => [
      key,
      !onlySignature || key === "signature" ? value.replace(/ /g, "+") : value,
    ]) as [string, string][];

  const fieldSets = [formFields, literalFields];
  const verified = [
    ...fieldSets.map((list) => sortFields(list)),
    ...fieldSets.map((list) => sortFields(list.filter(([key]) => key !== "signature"))),
    ...fieldSets.map((list) => sortFields(restorePlus(list, true))),
    ...fieldSets.map((list) => sortFields(restorePlus(list, false))),
  ].some(verify);
  if (!verified) {
    return { data: null, reject: "hash-mismatch", debug };
  }

  const authDate = Number(
    literalFields.find(([key]) => key === "auth_date")?.[1] ?? 0,
  );
  if (!Number.isFinite(authDate) || authDate <= 0) {
    return { data: null, reject: "bad-auth-date", debug };
  }
  const ageMs = Date.now() - authDate * 1000;
  debug.ageSec = Math.round(ageMs / 1000);
  if (ageMs < -60 * 60_000 || ageMs > maxAgeHours * 3600_000) {
    return { data: null, reject: "expired", debug };
  }

  let user: TelegramWebAppUser | null = null;
  const rawUser = literalFields.find(([key]) => key === "user")?.[1];
  if (rawUser) {
    try {
      const parsed = JSON.parse(rawUser) as TelegramWebAppUser;
      if (typeof parsed?.id === "number" && parsed.id > 0) user = parsed;
    } catch {
      user = null;
    }
  }
  return {
    data: {
      user,
      authDate,
      queryId: literalFields.find(([key]) => key === "query_id")?.[1] ?? null,
    },
    debug,
  };
}

/** decodeURIComponent без превращения '+' в пробел; мусор не бросает. */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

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

/**
 * Проверка подписи initData из Telegram WebApp по официальному алгоритму:
 * secret = HMAC_SHA256(botToken, "WebAppData"),
 * hash  = HMAC_SHA256(secret, dataCheckString), где dataCheckString —
 * все поля, кроме hash, отсортированные по ключу и склеенные через \n.
 */
export function parseInitData(
  initData: string,
  botToken: string,
  maxAgeHours: number,
): ParsedInitData | null {
  if (!initData || !botToken) return null;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }
  const receivedHash = params.get("hash");
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) return null;

  // По документации Telegram в data-check-string остаётся всё, кроме
  // hash (включая signature). На практике встречаются оба варианта —
  // принимаем каждый, оба остаются полноценной HMAC-проверкой секрета.
  const fields = [...params.entries()];
  const checkWithSignature = fields
    .filter(([key]) => key !== "hash")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const checkWithoutSignature = fields
    .filter(([key]) => key !== "hash" && key !== "signature")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = createHmac("sha256", botToken).update("WebAppData").digest();
  const verified = [checkWithSignature, checkWithoutSignature].some(
    (checkString) => {
      const computed = createHmac("sha256", secret)
        .update(checkString)
        .digest("hex");
      const a = Buffer.from(computed, "hex");
      const b = Buffer.from(receivedHash.toLowerCase(), "hex");
      return a.length === b.length && timingSafeEqual(a, b);
    },
  );
  if (!verified) return null;

  const authDate = Number(params.get("auth_date") ?? 0);
  if (!Number.isFinite(authDate) || authDate <= 0) return null;
  const ageMs = Date.now() - authDate * 1000;
  if (ageMs < -5 * 60_000 || ageMs > maxAgeHours * 3600_000) return null;

  let user: TelegramWebAppUser | null = null;
  const rawUser = params.get("user");
  if (rawUser) {
    try {
      const parsed = JSON.parse(rawUser) as TelegramWebAppUser;
      if (typeof parsed?.id === "number" && parsed.id > 0) user = parsed;
    } catch {
      user = null;
    }
  }
  return { user, authDate, queryId: params.get("query_id") };
}

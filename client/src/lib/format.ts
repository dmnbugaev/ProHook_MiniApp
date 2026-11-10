export type Availability = "plenty" | "available" | "low" | "unavailable" | "unknown";

/** ₽ из копеек: 199000 → «1 990 ₽». */
export function rub(kopecks: number | null | undefined): string {
  if (kopecks === null || kopecks === undefined || kopecks <= 0) return "—";
  const value = Math.round(kopecks / 100);
  return `${value.toLocaleString("ru-RU")} ₽`;
}

export function formatPhone(phone: string): string {
  if (!/^7\d{10}$/.test(phone)) return phone;
  return `+7 (${phone.slice(1, 4)}) ${phone.slice(4, 7)}-${phone.slice(7, 9)}-${phone.slice(9, 11)}`;
}

/** Город-аббревиатура в имени точки («МСК.») — город показан рядом. */
const CITY_PREFIX_TOKENS: ReadonlySet<string> = new Set(["мск"]);

/** Значимые токены адреса: буквы (≥2), цифры отброшены («6е» → «е»). */
function addressTokens(value: string, dropCityPrefix: boolean): Set<string> {
  const tokens = new Set<string>();
  for (const raw of value.toLowerCase().replace(/ё/g, "е").split(/[^\p{L}\p{N}]+/u)) {
    const letters = raw.replace(/\d+/gu, "");
    if (letters.length < 2) continue;
    if (dropCityPrefix && CITY_PREFIX_TOKENS.has(letters)) continue;
    tokens.add(letters);
  }
  return tokens;
}

/**
 * Имя точки часто повторяет адрес («2 садовая 99» / «ул. 2-я Садовая, 99»):
 * если значимая часть имени целиком входит в адрес — имя избыточно,
 * заголовком становится сам адрес. «Вокзал» и «Ильинская площадь»
 * именами остаются — адреса их не повторяют.
 */
function isNameRedundant(name: string, address: string): boolean {
  const nameTokens = addressTokens(name, true);
  if (nameTokens.size === 0) return true;
  const addressSet = addressTokens(address, false);
  for (const token of nameTokens) {
    if (!addressSet.has(token)) return false;
  }
  return true;
}

/** Заголовок и подпись точки без повтора адреса. */
export function storeLines(store: {
  name: string;
  address?: string;
}): { title: string; address: string | null } {
  if (store.address && isNameRedundant(store.name, store.address)) {
    return { title: store.address, address: null };
  }
  return { title: store.name, address: store.address ?? null };
}

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  plenty: "Много",
  available: "В наличии",
  low: "Мало",
  unavailable: "Нет в наличии",
  unknown: "Наличие уточняется",
};

/** Оценка сверху количества в заявку по бакету наличия (как на сайте). */
export function availabilityCap(availability: Availability): number {
  switch (availability) {
    case "plenty":
    case "available":
      return 10;
    case "low":
    case "unknown":
      return 3;
    default:
      return 0;
  }
}

export const RESERVATION_STATUS = {
  PENDING: { label: "Ожидает обработки", icon: "🕐" },
  READY: { label: "Готова к выдаче", icon: "✅" },
  COMPLETED: { label: "Выдана", icon: "🏁" },
  REJECTED: { label: "Отклонена", icon: "🚫" },
  CANCELLED: { label: "Отменена", icon: "🗑" },
} as const;

export type ReservationStatus = keyof typeof RESERVATION_STATUS;

export interface ReservationItemView {
  productId: string;
  name: string;
  sku: string;
  unit?: string;
  unitPrice: number;
  quantity: number;
}

export interface ReservationView {
  publicId: string;
  status: ReservationStatus;
  storeName: string;
  storeAddress?: string;
  comment: string;
  items: ReservationItemView[];
  createdAt: string;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  }).format(date);
}

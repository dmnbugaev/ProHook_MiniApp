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

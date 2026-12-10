export type Availability =
  | "plenty"
  | "available"
  | "low"
  | "unavailable"
  | "unknown";

export type LegalClass =
  | "UNREGULATED"
  | "ACCESSORY"
  | "REGULATED_NICOTINE"
  | "REGULATED_TOBACCO"
  | "REGULATED_DEVICE"
  | "REGULATED_POUCH"
  | "REGULATED_HOOKAH";

export interface SeedOffer {
  storeId: string;
  /** Копейки, как в МойСклад-снимке сайта. */
  price: number;
  availability: Availability;
}

export interface SeedAttribute {
  code: string;
  name: string;
  value: string;
}

export interface SeedProduct {
  id: string;
  slug: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName?: string;
  unit?: string;
  agePublic: boolean;
  legalClass: LegalClass;
  description?: string;
  /** Идентификаторы фотографий МойСклад (бинарник отдаёт сервер). */
  images: { id: string; alt: string }[];
  attributes: SeedAttribute[];
  offers: SeedOffer[];
  publishedAt: string;
  /**
   * Дата первого появления товара в каталоге приложения (history
   * sync-catalog.mjs). «Новинки» считаются по ней: список товаров
   * МойСклад не отдаёт дату создания позиции, а дата обновления
   * меняется при любой правке — по ней старый товар всплывал в
   * новинках.
   */
  arrivedAt?: string;
}

export interface SeedCategory {
  id: string;
  slug: string;
  name: string;
  parentId?: string;
  productCount: number;
}

export interface SeedStore {
  id: string;
  cityId: string;
  name: string;
  address?: string;
  hours?: string;
}

export interface CatalogContent {
  contacts: {
    phone: string;
    phoneHref: string;
    email: string;
    vk: string;
    telegram: string;
    hours: string;
  };
  seller: {
    legalName: string;
    shortName: string;
    inn: string;
    ogrnip: string;
  };
}

export interface SeedFile {
  version: 1;
  source: string;
  updatedAt: string;
  stockUpdatedAt?: string;
  /** Точные остатки stock − reserve; только серверная проверка резерва. */
  stockDetail?: Record<string, Record<string, number>>;
  cities: { id: string; name: string }[];
  stores: SeedStore[];
  categories: SeedCategory[];
  products: SeedProduct[];
  content: CatalogContent;
}

export type CatalogSort =
  | "popular"
  | "price-asc"
  | "price-desc"
  | "newest"
  | "name";

export interface CatalogQuery {
  q?: string;
  category?: string;
  storeId?: string;
  availableOnly?: boolean;
  sort?: CatalogSort;
  /** Витрина «Новинки»: только поступления за последние N дней. */
  freshDays?: number;
  /**
   * Случайный порядок выдачи при каждом запросе (Fisher–Yates) вместо
   * сортировки — ротация поступлений на витрине «Новинки». Пагинация с
   * ним не сочетается: каждая страница — новая выборка.
   */
  shuffle?: boolean;
  page?: number;
  limit?: number;
}

export interface ProductListItem {
  id: string;
  slug: string;
  sku: string;
  name: string;
  categoryName?: string;
  unit?: string;
  agePublic: boolean;
  minPrice: number | null;
  /**
   * Наличие для витрины: оффер выбранного магазина, иначе лучшее по
   * сети. «unavailable» без магазина — товара нет нигде; в точке без
   * оффера — не продаётся именно там.
   */
  availability: Availability;
  /** Цена конкретного магазина, если запрос с storeId. */
  offer?: { price: number | null; availability: Availability } | null;
  /**
   * Категория «без адреса магазина» (жидкости ICE FOX, шайбы, пластинки):
   * наличие по точкам не показываем, заказать можно в любом магазине.
   */
  noStoreAvailability?: boolean;
  /** Есть ли фотография (для превью в каталоге). */
  hasImage: boolean;
}

export interface ProductDetail extends ProductListItem {
  description?: string;
  attributes: SeedAttribute[];
  offers: SeedOffer[];
  /** Число точек, где товар доступен (plenty/available/low). */
  availableStoresCount: number;
  /** Всего фотографий у товара. */
  imageCount: number;
}

export interface CatalogMeta {
  cities: { id: string; name: string }[];
  stores: SeedStore[];
  categories: SeedCategory[];
  updatedAt: string;
  productsTotal: number;
  content: CatalogContent;
}

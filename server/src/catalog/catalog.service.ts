import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { existsSync, readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { config } from "../config/env";
import {
  matchesQuery,
  normalizeText,
  queryVariants,
  suggestQueries,
  type SuggestEntry,
} from "./search";
import type {
  Availability,
  CatalogMeta,
  CatalogQuery,
  CatalogSort,
  ProductDetail,
  ProductListItem,
  SeedCategory,
  SeedFile,
  SeedProduct,
  SeedStore,
} from "./catalog.types";

const SEED_PATH = resolve(process.cwd(), "data/catalog-seed.json");
const STOCK_SOURCE_PATH = resolve(
  process.cwd(),
  config.webroot,
  ".cache/moysklad/catalog.json",
);
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const AVAILABLE_SET: ReadonlySet<Availability> = new Set([
  "plenty",
  "available",
  "low",
] as Availability[]);
const AVAILABILITY_RANK: Record<Availability, number> = {
  plenty: 5,
  available: 4,
  low: 3,
  unknown: 2,
  unavailable: 1,
};

/**
 * Категории «без адреса магазина» (жидкости ICE FOX, шайбы, пластинки):
 * наличие по точкам не показываем — товар заказывается в любом магазине
 * сети и всегда помечается как доступный (правило заказчика).
 */
const NO_STORE_CATEGORY_NAMES: ReadonlySet<string> = new Set([
  "ice fox",
  "пластинки",
  "шайбы",
]);

/** Нормализованные имена для сравнения категорий: «Шайбы» → «шайбы». */
function normalizeCategoryName(name: string): string {
  return name.toLowerCase().replace(/ё/g, "е").trim();
}

/** Fisher–Yates на месте; возвращает тот же массив для удобства. */
function shuffled<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

interface PreparedProduct {
  product: SeedProduct;
  haystack: string;
  minPrice: number | null;
  bestAvailability: Availability;
  availableStoresCount: number;
}

interface StockSourceSnapshot {
  stockUpdatedAt?: number;
  products: {
    id: string;
    offers?: { storeId: string; price: number; availability: Availability }[];
  }[];
  stockDetail?: Record<string, Record<string, number>>;
}

/** Страница выдачи каталога; при нуле результатов — подсказки поиска. */
export interface ProductsPage {
  items: ProductListItem[];
  total: number;
  page: number;
  pageCount: number;
  suggestions?: string[];
}

/**
 * Каталог на основе снимка МойСклад, подготовленного скриптом
 * sync-catalog.mjs из данных сайта ПроХук. Ассортимент загружается при
 * старте, цены и остатки периодически обновляются из живого снимка сайта;
 * изображения намеренно не публикуются (юридическое правило
 * сайта: фотографии ассортимента 18+ только после проверки возраста).
 */
@Injectable()
export class CatalogService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CatalogService.name);
  private seed: SeedFile | null = null;
  private stockRefreshTimer?: NodeJS.Timeout;
  private stockRefresh: Promise<void> | null = null;
  private stockSourceMtimeMs: number | null = null;
  private prepared: PreparedProduct[] = [];
  private readonly bySlug = new Map<string, PreparedProduct>();
  private readonly byId = new Map<string, PreparedProduct>();
  private readonly categoriesById = new Map<string, SeedCategory>();
  private readonly categoriesBySlug = new Map<string, SeedCategory>();
  private readonly childrenOf = new Map<string, string[]>();
  private readonly descendantsCache = new Map<string, Set<string>>();
  private readonly storeIds = new Set<string>();
  /** Категории «без адреса магазина» вместе с потомками. */
  private readonly noStoreCategoryIds = new Set<string>();
  /** Словарь слов каталога для подсказок «возможно, вы имели в виду». */
  private searchVocabulary: SuggestEntry[] = [];

  onModuleInit(): void {
    this.loadSeed();
    void this.ensureStockFresh().catch((error: unknown) => {
      this.logStockRefreshFailure(error);
    });
    this.stockRefreshTimer = setInterval(() => {
      void this.ensureStockFresh().catch((error: unknown) => {
        this.logStockRefreshFailure(error);
      });
    }, config.catalogStockRefreshMs);
    this.stockRefreshTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.stockRefreshTimer) clearInterval(this.stockRefreshTimer);
  }

  /** Перед резервом остаток всегда сверяется с последним снимком сайта. */
  async ensureStockFresh(): Promise<void> {
    if (this.stockRefresh) return this.stockRefresh;
    const task = this.refreshStock();
    this.stockRefresh = task;
    try {
      await task;
    } finally {
      if (this.stockRefresh === task) this.stockRefresh = null;
    }
  }

  private async refreshStock(): Promise<void> {
    const sourceStat = await stat(STOCK_SOURCE_PATH);
    if (sourceStat.mtimeMs === this.stockSourceMtimeMs) return;
    const source = JSON.parse(
      await readFile(STOCK_SOURCE_PATH, "utf8"),
    ) as StockSourceSnapshot;
    if (!Array.isArray(source.products)) {
      throw new Error("Снимок сайта не содержит список товаров");
    }
    if (!this.seed) throw new Error("Базовый каталог мини-приложения не загружен");

    const sourceById = new Map(
      source.products.map((product) => [product.id, product]),
    );
    const products = this.seed.products.map((product) => {
      if (product.id.startsWith("manual-")) return product;
      const fresh = sourceById.get(product.id);
      if (!fresh) return { ...product, offers: [] };
      return {
        ...product,
        offers: (fresh.offers ?? [])
          .filter((offer) => offer.price > 0)
          .map((offer) => ({
            storeId: offer.storeId,
            price: offer.price,
            availability: offer.availability,
          })),
      };
    });
    const stockDetail: NonNullable<SeedFile["stockDetail"]> = {};
    for (const product of products) {
      const byStore = source.stockDetail?.[product.id];
      if (byStore) stockDetail[product.id] = byStore;
    }
    this.seed = {
      ...this.seed,
      products,
      stockDetail,
      stockUpdatedAt: source.stockUpdatedAt
        ? new Date(source.stockUpdatedAt).toISOString()
        : new Date(sourceStat.mtimeMs).toISOString(),
    };
    this.rebuild();
    this.stockSourceMtimeMs = sourceStat.mtimeMs;
  }

  private loadSeed(): void {
    if (!existsSync(SEED_PATH)) {
      this.logger.error(
        `Не найден ${SEED_PATH}. Выполните: npm run -w server sync:catalog`,
      );
      return;
    }
    this.seed = JSON.parse(readFileSync(SEED_PATH, "utf8")) as SeedFile;
    this.rebuild();
  }

  private rebuild(): void {
    if (!this.seed) return;
    const started = Date.now();
    this.prepared = [];
    this.bySlug.clear();
    this.byId.clear();
    this.categoriesById.clear();
    this.categoriesBySlug.clear();
    this.childrenOf.clear();
    this.descendantsCache.clear();
    this.storeIds.clear();
    this.noStoreCategoryIds.clear();
    this.searchVocabulary = [];
    for (const category of this.seed.categories) {
      this.categoriesById.set(category.id, category);
      this.categoriesBySlug.set(category.slug, category);
      if (category.parentId) {
        const list = this.childrenOf.get(category.parentId) ?? [];
        list.push(category.id);
        this.childrenOf.set(category.parentId, list);
      }
    }
    for (const store of this.seed.stores) this.storeIds.add(store.id);
    for (const category of this.seed.categories) {
      if (!NO_STORE_CATEGORY_NAMES.has(normalizeCategoryName(category.name))) {
        continue;
      }
      for (const id of this.descendants(category.id)) {
        this.noStoreCategoryIds.add(id);
      }
    }
    this.prepared = this.seed.products.map((product) => {
      const offers = product.offers ?? [];
      const positive = offers.filter((offer) => offer.price > 0);
      const bestAvailability = offers.reduce<Availability>(
        (best, offer) =>
          AVAILABILITY_RANK[offer.availability] > AVAILABILITY_RANK[best]
            ? offer.availability
            : best,
        "unknown",
      );
      const prepared: PreparedProduct = {
        product,
        haystack: normalizeText(
          [product.name, product.sku, product.categoryName ?? ""].join(" "),
        ),
        minPrice:
          positive.length > 0
            ? Math.min(...positive.map((offer) => offer.price))
            : null,
        bestAvailability,
        availableStoresCount: offers.filter((offer) =>
          AVAILABLE_SET.has(offer.availability),
        ).length,
      };
      this.bySlug.set(product.slug, prepared);
      this.byId.set(product.id, prepared);
      return prepared;
    });
    this.buildSearchVocabulary();
    this.logger.log(
      `Каталог загружен: ${this.prepared.length} товаров, ` +
        `${this.seed.categories.length} категорий, ` +
        `${this.seed.stores.length} магазинов, ` +
        `словарь поиска ${this.searchVocabulary.length} слов ` +
        `(${Date.now() - started} мс)`,
    );
  }

  private logStockRefreshFailure(error: unknown): void {
    this.logger.error(
      `Не удалось обновить остатки из ${STOCK_SOURCE_PATH}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  /** Слова названий (3+ буквы) с частотой — база нечёткого поиска. */
  private buildSearchVocabulary(): void {
    const counts = new Map<string, SuggestEntry>();
    for (const { product } of this.prepared) {
      for (const word of product.name.split(/[^\p{L}\p{N}]+/u)) {
        if (word.length < 3) continue;
        const normalized = normalizeText(word);
        if (!normalized) continue;
        const entry = counts.get(normalized);
        if (entry) entry.count += 1;
        else counts.set(normalized, { display: word, normalized, count: 1 });
      }
    }
    // Длинный хвост единичных слов не помогает искать — режем словарь.
    this.searchVocabulary = [...counts.values()]
      .filter((entry) => entry.count >= 2 || entry.normalized.length >= 4)
      .sort((a, b) => b.count - a.count)
      .slice(0, 20000);
  }

  meta(): CatalogMeta {
    const emptyContent = {
      contacts: {
        phone: "",
        phoneHref: "",
        email: "",
        vk: "",
        telegram: "",
        hours: "",
      },
      seller: { legalName: "", shortName: "", inn: "", ogrnip: "" },
    };
    return {
      cities: this.seed?.cities ?? [],
      stores: this.seed?.stores ?? [],
      categories: this.seed?.categories ?? [],
      updatedAt: this.seed?.updatedAt ?? new Date(0).toISOString(),
      productsTotal: this.prepared.length,
      content: this.seed?.content ?? emptyContent,
    };
  }

  storeExists(storeId: string): boolean {
    return this.storeIds.has(storeId);
  }

  findStore(storeId: string): SeedStore | null {
    return this.seed?.stores.find((store) => store.id === storeId) ?? null;
  }

  findProductById(productId: string): SeedProduct | null {
    return this.byId.get(productId)?.product ?? null;
  }

  /** Точный свободный остаток; null — в снимке есть только бакет наличия. */
  availableQuantity(productId: string, storeId: string): number | null {
    if (this.noStoreAvailability(productId)) return null;
    const quantity = this.seed?.stockDetail?.[productId]?.[storeId];
    return typeof quantity === "number" && Number.isFinite(quantity)
      ? Math.max(0, Math.floor(quantity))
      : null;
  }

  /**
   * Товар категории «без адреса магазина»: наличие по точкам не
   * показывается, заказать можно в любом магазине сети.
   */
  noStoreAvailability(productId: string): boolean {
    const categoryId = this.byId.get(productId)?.product.categoryId;
    return categoryId !== undefined && this.noStoreCategoryIds.has(categoryId);
  }

  /** Категория и все её потомки (родитель включает товары дочерних). */
  private descendants(categoryId: string): Set<string> {
    const cached = this.descendantsCache.get(categoryId);
    if (cached) return cached;
    const ids = new Set<string>([categoryId]);
    const queue = [categoryId];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      for (const child of this.childrenOf.get(current) ?? []) {
        if (!ids.has(child)) {
          ids.add(child);
          queue.push(child);
        }
      }
    }
    this.descendantsCache.set(categoryId, ids);
    return ids;
  }

  /** Цена товара: в конкретном магазине или минимальная по сети. */
  offerForStore(
    product: SeedProduct,
    storeId?: string,
  ): { price: number | null; availability: Availability } {
    // Категории «без адреса магазина»: цена точки (если известна) или
    // сетевой минимум, наличие всегда «В наличии» — точку не раскрываем.
    if (this.noStoreCategoryIds.has(product.categoryId)) {
      const prepared = this.byId.get(product.id);
      const offer = storeId
        ? product.offers.find((item) => item.storeId === storeId)
        : undefined;
      const price =
        offer && offer.price > 0 ? offer.price : prepared?.minPrice ?? null;
      return { price, availability: price !== null ? "available" : "unavailable" };
    }
    if (storeId) {
      const offer = product.offers.find((item) => item.storeId === storeId);
      return {
        price: offer && offer.price > 0 ? offer.price : null,
        // Оффера нет — товар в этой точке не продаётся вовсе, а не
        // «уточняется»: карточка не должна пускть его в корзину.
        availability: offer?.availability ?? "unavailable",
      };
    }
    const prepared = this.byId.get(product.id);
    return {
      price: prepared?.minPrice ?? null,
      availability: prepared?.bestAvailability ?? "unknown",
    };
  }

  query(query: CatalogQuery): ProductsPage {
    const sort: CatalogSort = query.sort ?? "popular";
    const page = Math.max(1, Math.floor(query.page ?? 1));
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Math.floor(query.limit ?? DEFAULT_LIMIT)),
    );

    let categoryIds: Set<string> | null = null;
    if (query.category) {
      const category = this.categoriesBySlug.get(query.category);
      if (!category) {
        return { items: [], total: 0, page, pageCount: 0 };
      }
      categoryIds = this.descendants(category.id);
    }

    const variants = queryVariants(query.q ?? "");
    let pool = this.prepared;

    if (query.freshDays !== undefined) {
      // Витрина «Новинки»: только товары, появившиеся в каталоге за
      // последние N дней. Дата появления — собственная история
      // синхронизации (arrivedAt): правки старых товаров в МойСклад
      // её не меняют, поэтому в новинках не всплывают.
      const notBefore = Date.now() - query.freshDays * 86_400_000;
      pool = pool.filter((item) => {
        const arrived = Date.parse(item.product.arrivedAt ?? "");
        return Number.isFinite(arrived) && arrived >= notBefore;
      });
    }

    if (categoryIds) {
      pool = pool.filter((item) => categoryIds?.has(item.product.categoryId));
    }
    if (query.q) {
      pool = pool.filter((item) => matchesQuery(item.haystack, variants));
    }
    if (query.availableOnly) {
      pool = pool.filter((item) => {
        // «Без адреса магазина» — всегда в выдаче: точка не показатель.
        if (this.noStoreCategoryIds.has(item.product.categoryId)) return true;
        if (query.storeId) {
          const offer = item.product.offers.find(
            (entry) => entry.storeId === query.storeId,
          );
          return offer !== undefined && AVAILABLE_SET.has(offer.availability);
        }
        return item.availableStoresCount > 0;
      });
    } else if (query.storeId) {
      // В выбранном магазине нулевая цена скрывает товар (правило сайта) —
      // кроме категорий «без адреса магазина»: они заказываются везде.
      pool = pool.filter((item) => {
        if (this.noStoreCategoryIds.has(item.product.categoryId)) return true;
        const offer = item.product.offers.find(
          (entry) => entry.storeId === query.storeId,
        );
        return offer !== undefined && offer.price > 0;
      });
    }

    const sorted = query.shuffle
      ? // Витрина «Новинки»: случайный отбор при каждом запросе — ротация
        // поступлений вместо стабильного списка (решение заказчика);
        // пагинация с таким запросом не используется.
        shuffled([...pool])
      : [...pool].sort((a, b) => {
      // В первую очередь — то, что есть в наличии: ранг доступности
      // первичен, выбранная пользователем сортировка применяется внутри
      // групп наличия. Исключение — «новинки»: там чистый порядок по
      // дате поступления, иначе свежая позиция без наличия утонет.
      if (sort !== "newest") {
        const availabilityDiff = this.availabilityRank(b, query.storeId) -
          this.availabilityRank(a, query.storeId);
        if (availabilityDiff !== 0) return availabilityDiff;
      }
      switch (sort) {
        case "price-asc":
        case "price-desc": {
          const priceA = this.effectivePrice(a, query.storeId);
          const priceB = this.effectivePrice(b, query.storeId);
          if (priceA !== priceB) {
            return sort === "price-asc" ? priceA - priceB : priceB - priceA;
          }
          return 0;
        }
        case "newest":
          // Порядок по дате появления (история синхронизации); для сида
          // без arrivedAt — прежний порядок по publishedAt. Тай-брейк —
          // по названию, как на сайте (repositories/catalog.ts): все
          // поступления одного запуска синхронизации получают один штамп
          // arrivedAt, и publishedAt (= updated из МойСклад) как
          // тай-брейк поднимал бы отредактированный товар внутри партии.
          return (b.product.arrivedAt ?? b.product.publishedAt)
            .localeCompare(a.product.arrivedAt ?? a.product.publishedAt) ||
            a.product.name.localeCompare(b.product.name, "ru");
        case "name":
          return a.product.name.localeCompare(b.product.name, "ru");
        case "popular":
        default:
          return b.product.publishedAt.localeCompare(a.product.publishedAt);
      }
    });

    const total = sorted.length;
    const pageCount = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, pageCount);
    const slice = sorted.slice((safePage - 1) * limit, safePage * limit);
    return {
      items: slice.map((item) => this.toListItem(item.product, query.storeId)),
      total,
      page: safePage,
      pageCount,
      // Ничего не нашлось — предлагаем близкие слова каталога.
      ...(total === 0 && query.q
        ? { suggestions: suggestQueries(query.q, this.searchVocabulary) }
        : {}),
    };
  }

  detail(slug: string, storeId?: string): ProductDetail | null {
    const prepared = this.bySlug.get(slug);
    if (!prepared) return null;
    const product = prepared.product;
    const base = this.toListItem(product, storeId);
    return {
      ...base,
      description: product.description,
      attributes: product.attributes ?? [],
      offers: product.offers ?? [],
      availableStoresCount: prepared.availableStoresCount,
      imageCount: (product.images ?? []).length,
    };
  }

  /** Фотография товара по индексу — идентификатор из снимка МойСклад. */
  productImage(
    slug: string,
    index: number,
  ): { productId: string; imageAlt: string } | null {
    const prepared = this.bySlug.get(slug);
    const image = prepared?.product.images?.[index];
    if (!prepared || !image) return null;
    return { productId: prepared.product.id, imageAlt: image.alt };
  }

  private effectivePrice(item: PreparedProduct, storeId?: string): number {
    // «Без адреса магазина»: сортировка по сетевой цене.
    if (!storeId || this.noStoreCategoryIds.has(item.product.categoryId)) {
      return item.minPrice ?? Number.MAX_SAFE_INTEGER;
    }
    const offer = item.product.offers.find(
      (entry) => entry.storeId === storeId,
    );
    return offer && offer.price > 0 ? offer.price : Number.MAX_SAFE_INTEGER;
  }

  /** Ранг доступности для группировки: доступное — выше в выдаче. */
  private availabilityRank(item: PreparedProduct, storeId?: string): number {
    // «Без адреса магазина»: ранг по сети, точка не показатель.
    if (!storeId || this.noStoreCategoryIds.has(item.product.categoryId)) {
      return item.availableStoresCount > 0
        ? AVAILABILITY_RANK[item.bestAvailability]
        : 1;
    }
    const offer = item.product.offers.find(
      (entry) => entry.storeId === storeId,
    );
    return offer ? AVAILABILITY_RANK[offer.availability] : 1;
  }

  private toListItem(
    product: SeedProduct,
    storeId?: string,
  ): ProductListItem {
    const opaque = this.noStoreCategoryIds.has(product.categoryId);
    const offer = storeId ? this.offerForStore(product, storeId) : null;
    const prepared = this.byId.get(product.id);
    const hasAnyPrice =
      (offer?.price ?? prepared?.minPrice ?? null) !== null;
    return {
      id: product.id,
      slug: product.slug,
      sku: product.sku,
      name: product.name,
      categoryName: product.categoryName,
      unit: product.unit,
      agePublic: product.agePublic,
      minPrice: prepared?.minPrice ?? null,
      // Витринное наличие: точка важнее, без магазина — лучшее по сети.
      // Категории «без адреса магазина» всегда «В наличии» — точку не
      // раскрываем (правило заказчика).
      availability: opaque
        ? hasAnyPrice
          ? "available"
          : "unavailable"
        : offer?.availability ?? prepared?.bestAvailability ?? "unknown",
      offer,
      noStoreAvailability: opaque,
      hasImage: (product.images ?? []).length > 0,
    };
  }
}

#!/usr/bin/env node
/**
 * Готовит данные мини-приложения из проекта сайта ПроХук:
 *  - data/catalog-seed.json  — каталог из снимка МойСклад (.cache/moysklad/catalog.json)
 *  - data/promos-seed.json   — активные акции из промо-бота сайта
 *  - data/promos-media/      — изображения акций (snapshot: <promoId>.<ext>)
 *
 * Юридические правила сайта сохраняются: изображения товаров не
 * публикуются, свободные описания регулируемых категорий не публикуются,
 * запрещённые и неклассифицированные категории исключаются.
 */
import {
  existsSync,
  mkdirSync,
  copyFileSync,
  writeFileSync,
  rmSync,
  readFileSync,
} from "node:fs";
import { resolve, extname } from "node:path";
import { loadEnvFile } from "./lib.mjs";

loadEnvFile();

const WEBROOT = resolve(
  process.cwd(),
  process.env.PROHOOK_WEBROOT?.trim() || "../../ProHook_WebSite",
);
const SNAPSHOT = resolve(WEBROOT, ".cache/moysklad/catalog.json");
const PROMOS_FILE = resolve(WEBROOT, ".data/promos/promos.json");
const PROMOS_MEDIA = resolve(WEBROOT, ".data/promos/media");
const OUT_DIR = resolve(process.cwd(), "data");

// Публикуемые классы — как в shared/legal/classification.ts сайта.
const PUBLISHABLE = new Set([
  "UNREGULATED",
  "ACCESSORY",
  "REGULATED_NICOTINE",
  "REGULATED_TOBACCO",
  "REGULATED_DEVICE",
  "REGULATED_POUCH",
  "REGULATED_HOOKAH",
]);
// Свободные описания разрешены только нерегулируемым позициям.
const DESCRIPTION_ALLOWED = new Set(["UNREGULATED", "ACCESSORY"]);

// Часы работы точек по стабильным ID МойСклад (server/data/store-hours.ts сайта).
const STORE_HOURS_OVERRIDES = {
  "9f4d4ab1-4e90-11f1-0a80-063800040ddb": "Ежедневно, 9:00–22:00",
  "eaff8706-db12-11f0-0a80-10430004dc03": "Ежедневно, 9:00–21:00",
};
const NETWORK_HOURS = "Ежедневно, 9:00–22:00";

const CONTENT = {
  contacts: {
    phone: "+7 (8452) 94-67-44",
    phoneHref: "tel:+78452946744",
    email: "prohooksar@mail.ru",
    vk: "https://vk.ru/prohook64",
    telegram: "https://t.me/prohooksar",
    hours: NETWORK_HOURS,
  },
  seller: {
    legalName: "Индивидуальный предприниматель Гуева Кристина Эдуардовна",
    shortName: "ИП Гуева К. Э.",
    inn: "644910846228",
    ogrnip: "325645700077318",
  },
};

function main() {
  if (!existsSync(SNAPSHOT)) {
    console.error(`Снимок не найден: ${SNAPSHOT}`);
    console.error("Сначала обновите каталог сайта: npm run catalog:sync (в ProHook_WebSite)");
    process.exit(1);
  }
  console.log("Читаю снимок:", SNAPSHOT);
  const snapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8"));

  const cities = snapshot.meta.cities.map((city) => ({ id: city.id, name: city.name }));
  const stores = snapshot.meta.stores.map((store) => ({
    id: store.id,
    cityId: store.cityId,
    name: store.name,
    address: store.address ?? undefined,
    hours: STORE_HOURS_OVERRIDES[store.id] ?? NETWORK_HOURS,
  }));

  const products = [];
  for (const product of snapshot.products) {
    if (!PUBLISHABLE.has(product.legalClass)) continue;
    const positive = (product.offers ?? []).some((offer) => offer.price > 0);
    if (!positive) continue;
    products.push({
      id: product.id,
      slug: product.slug,
      sku: product.sku,
      name: product.name,
      categoryId: product.categoryId,
      categoryName: product.categoryName ?? undefined,
      unit: product.unit ?? undefined,
      agePublic: Boolean(product.agePublic),
      legalClass: product.legalClass,
      ...(DESCRIPTION_ALLOWED.has(product.legalClass) && product.description
        ? { description: String(product.description).slice(0, 2000) }
        : {}),
      // Идентификаторы фотографий МойСклад: бинарные данные отдаёт
      // images-эндпоинт сервера по запросу (токен — только на сервере).
      images: (product.images ?? []).slice(0, 5).map((image) => ({
        id: String(image.id ?? ""),
        alt: String(image.alt ?? product.name),
      })),
      attributes: (product.attributes ?? [])
        .filter((attribute) => attribute.value)
        .slice(0, 12)
        .map((attribute) => ({
          code: String(attribute.code ?? ""),
          name: String(attribute.name ?? ""),
          value: String(attribute.value ?? ""),
        })),
      offers: (product.offers ?? [])
        .filter((offer) => offer.price > 0)
        .map((offer) => ({
          storeId: offer.storeId,
          price: offer.price,
          availability: offer.availability,
        })),
      publishedAt: product.publishedAt,
    });
  }

  // Категории: публикуются АБСОЛЮТНО все из МойСклад — счётчик товаров
  // пересчитывается, пустые категории остаются в справочнике.
  const categories = snapshot.meta.categories.map((category) => ({
    id: category.id,
    slug: category.slug,
    name: category.name,
    parentId: category.parentId ?? undefined,
    productCount: 0,
  }));
  const ownCount = new Map();
  for (const product of products) {
    ownCount.set(product.categoryId, (ownCount.get(product.categoryId) ?? 0) + 1);
  }
  const childrenOf = new Map();
  for (const category of categories) {
    if (!category.parentId) continue;
    const list = childrenOf.get(category.parentId) ?? [];
    list.push(category.id);
    childrenOf.set(category.parentId, list);
  }
  const totalCount = (id, seen = new Set()) => {
    if (seen.has(id)) return 0;
    seen.add(id);
    let sum = ownCount.get(id) ?? 0;
    for (const child of childrenOf.get(id) ?? []) sum += totalCount(child, seen);
    return sum;
  };
  const kept = categories.map((category) => ({
    ...category,
    productCount: totalCount(category.id),
  }));

  mkdirSync(OUT_DIR, { recursive: true });
  const seed = {
    version: 1,
    source: "moysklad-snapshot via ProHook_WebSite",
    updatedAt: snapshot.updatedAt ? new Date(snapshot.updatedAt).toISOString() : new Date().toISOString(),
    cities,
    stores,
    categories: kept,
    products,
    content: CONTENT,
  };
  const seedPath = resolve(OUT_DIR, "catalog-seed.json");
  writeFileSync(seedPath, JSON.stringify(seed));
  console.log(
    `Каталог: ${products.length} товаров (из ${snapshot.products.length}), ` +
      `${kept.length} категорий (из ${categories.length}), ${stores.length} магазинов`,
  );
  console.log("Файл:", seedPath);

  // Акции: снимок активных карточек сайта + их изображения.
  if (existsSync(PROMOS_FILE)) {
    const promosStore = JSON.parse(readFileSync(PROMOS_FILE, "utf8"));
    const active = (promosStore.promos ?? []).filter((promo) => promo.status === "active");
    const seedPromos = {
      version: 1,
      promos: active.map((promo) => ({
        id: promo.id,
        title: promo.title,
        text: promo.text ?? "",
        badge: promo.badge ?? null,
        accent: promo.accent ?? null,
        ctaLabel: promo.ctaLabel ?? null,
        ctaHref: promo.ctaHref ?? null,
        mediaFile: promo.mediaFile ?? null,
        status: promo.status,
        order: promo.order ?? 0,
        createdAt: promo.createdAt,
      })),
    };
    writeFileSync(resolve(OUT_DIR, "promos-seed.json"), JSON.stringify(seedPromos, null, 2));
    const mediaOut = resolve(OUT_DIR, "promos-media");
    rmSync(mediaOut, { recursive: true, force: true });
    mkdirSync(mediaOut, { recursive: true });
    let copied = 0;
    if (existsSync(PROMOS_MEDIA)) {
      for (const promo of active) {
        if (!promo.mediaFile) continue;
        const source = resolve(PROMOS_MEDIA, promo.mediaFile);
        if (!existsSync(source)) continue;
        const ext = extname(promo.mediaFile) || ".jpg";
        copyFileSync(source, resolve(mediaOut, `${promo.id}${ext}`));
        copied += 1;
      }
    }
    console.log(`Акции: ${active.length} активных, ${copied} изображений скопировано`);
  } else {
    console.log("Акции сайта не найдены — data/promos-seed.json не обновлялся");
  }
  // Если промо-снимок ещё не создан, но каталог сайта доступен — при первом
  // запуске создадим пустой, чтобы приложение не падало.
  if (!existsSync(resolve(OUT_DIR, "promos-seed.json"))) {
    writeFileSync(resolve(OUT_DIR, "promos-seed.json"), JSON.stringify({ version: 1, promos: [] }, null, 2));
    console.log("Создан пустой data/promos-seed.json");
  }
}

main();

import type { Availability } from "./format";

/** DTO как в server/src/catalog/catalog.types.ts. */
export interface ProductListItemDto {
  id: string;
  slug: string;
  sku: string;
  name: string;
  categoryName?: string;
  unit?: string;
  agePublic: boolean;
  minPrice: number | null;
  /** Витринное наличие: оффер выбранного магазина или лучшее по сети. */
  availability: Availability;
  offer?: { price: number | null; availability: Availability } | null;
  /** Категория «без адреса магазина»: наличие по точкам не показываем. */
  noStoreAvailability?: boolean;
  hasImage: boolean;
}

export interface ProductDetailDto extends ProductListItemDto {
  description?: string;
  attributes: { code: string; name: string; value: string }[];
  offers: { storeId: string; price: number; availability: Availability }[];
  availableStoresCount: number;
  imageCount: number;
}

export interface ProductsPageDto {
  items: ProductListItemDto[];
  total: number;
  page: number;
  pageCount: number;
  /** Ничего не нашлось — близкие слова каталога («возможно, вы имели в виду»). */
  suggestions?: string[];
}

export interface PromoDto {
  id: string;
  title: string;
  text: string;
  badge: string | null;
  accent: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  hasImage: boolean;
  createdAt: string;
}

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, apiUrl } from "@/api/client";
import type { ProductDetailDto } from "@/lib/types";
import {
  AVAILABILITY_LABELS,
  availabilityCap,
  rub,
  storeLines,
  type Availability,
} from "@/lib/format";
import { useCatalog } from "@/composables/useCatalog";
import { useSelection } from "@/composables/useSelection";
import { useTelegram } from "@/composables/useTelegram";
import { track } from "@/lib/events";
import AppIcon from "@/components/AppIcon.vue";
import QuantityStepper from "@/components/QuantityStepper.vue";

const props = defineProps<{ slug: string }>();

const route = useRoute();
const router = useRouter();
const catalog = useCatalog();
const selection = useSelection();
const { tg, mainButton, backButton, haptic, hapticNotify, alert, openLink } =
  useTelegram();

const product = ref<ProductDetailDto | null>(null);
const error = ref<string | null>(null);
const loading = ref(true);
const quantity = ref(1);
/** Текущий кадр галереи (1-based) — обновляется при прокрутке. */
const galleryIndex = ref(1);
const galleryEl = ref<HTMLElement | null>(null);

const availability = computed<Availability>(
  () => product.value?.availability ?? "unknown",
);
const price = computed<number | null>(
  () => product.value?.offer?.price ?? product.value?.minPrice ?? null,
);
/** Точка не даёт цены — показываем сетевой минимум с «от». */
const priceFrom = computed(() => !product.value?.offer?.price);
const maxQuantity = computed(() => availabilityCap(availability.value));
const inList = computed(() =>
  product.value ? selection.quantityOf(product.value.id) : 0,
);

const availabilityClass = computed(() => {
  switch (availability.value) {
    case "plenty":
    case "available":
      return "ok";
    case "low":
      return "low";
    case "unavailable":
      return "none";
    default:
      return "";
  }
});

/**
 * Категория «без адреса магазина» (жидкости ICE FOX, шайбы, пластинки):
 * заказывается в любой точке, наличие по магазинам не показываем.
 */
const noStore = computed(() => product.value?.noStoreAvailability ?? false);

async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const params = new URLSearchParams();
    if (catalog.storeId.value) params.set("storeId", catalog.storeId.value);
    product.value = await api<ProductDetailDto>(
      `/api/products/${props.slug}${params.size ? `?${params}` : ""}`,
    );
    galleryIndex.value = 1;
    track("product_view", { slug: props.slug.slice(0, 64) });
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : "Товар не найден";
  } finally {
    loading.value = false;
  }
}

/** Индекс видимого кадра при горизонтальной прокрутке галереи. */
function onGalleryScroll(): void {
  const element = galleryEl.value;
  if (!element) return;
  const index = Math.round(element.scrollLeft / element.clientWidth) + 1;
  if (index !== galleryIndex.value) {
    galleryIndex.value = index;
    haptic("light");
  }
}

/** Битое фото не ломает прокрутку: кадр скрывается, ширина сохраняется. */
function hideGalleryImage(event: Event): void {
  const target = event.target as HTMLElement | null;
  if (target) target.style.visibility = "hidden";
}

/** Прямая ссылка мини-приложения на товар: t.me/<bot>/app?startapp=p_<slug>. */
const BOT_APP_LINK = "https://t.me/prohook_app_bot/app";

function shareProduct(): void {
  if (!product.value) return;
  haptic("light");
  const url = `${BOT_APP_LINK}?startapp=${encodeURIComponent(`p_${product.value.slug}`)}`;
  const text = `${product.value.name} — каталог «ПроХук»`;
  openLink(
    `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
  );
}

onMounted(async () => {
  await catalog.loadMeta();
  await load();
  if (backButton) {
    backButton.show();
    backButton.onClick(() => router.back());
  }
  if (mainButton) {
    mainButton
      .setParams({ color: "#fffe00", text_color: "#000000", is_active: true })
      .setText(mainButtonText())
      .show()
      .onClick(onMainButton);
  }
});

onBeforeUnmount(() => {
  if (mainButton) {
    mainButton.offClick(onMainButton).hide();
    mainButton.setParams({ is_visible: false });
  }
  if (backButton) backButton.hide();
});

watch(
  () => [props.slug, catalog.storeId.value],
  () => void load(),
);

function mainButtonText(): string {
  return `Добавить в корзину · ${quantity.value} шт.`;
}

watch(quantity, () => {
  mainButton?.setText(mainButtonText());
});

function onMainButton(): void {
  if (!product.value || maxQuantity.value === 0) return;
  const result = selection.add(
    {
      id: product.value.id,
      slug: product.value.slug,
      name: product.value.name,
      sku: product.value.sku,
      unit: product.value.unit,
      price: price.value,
    },
    quantity.value,
    availability.value,
  );
  if (result.ok) {
    haptic("medium");
    hapticNotify("success");
    track("add_to_list", { slug: props.slug.slice(0, 64) });
    router.push({ name: "selection" });
  } else {
    hapticNotify("error");
    void alert(result.reason ?? "Не удалось добавить");
  }
}

const routeStoreHint = computed(() =>
  catalog.selectedStore.value
    ? `в «${storeLines(catalog.selectedStore.value).title}»`
    : "во всех магазинах",
);

/** Бейдж наличия: без адреса точки для категорий «в любой точке». */
const availabilityBadge = computed(() =>
  noStore.value
    ? AVAILABILITY_LABELS[availability.value]
    : `${AVAILABILITY_LABELS[availability.value]} ${routeStoreHint.value}`,
);

/** «в 1 магазине / в 2 магазинах / в 5 магазинах». */
function storesWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "магазине";
  return "магазинах";
}
</script>

<template>
  <div>
    <div v-if="loading" class="loading">
      <span class="skeleton title-skeleton" />
      <span class="skeleton" />
      <span class="skeleton" />
    </div>

    <div v-else-if="error" class="empty-state">
      <div class="icon"><AppIcon name="frown" :size="30" /></div>
      <p>{{ error }}</p>
      <RouterLink class="btn quiet small" to="/catalog">В каталог</RouterLink>
    </div>

    <article v-else-if="product">
      <nav class="crumbs">
        <RouterLink to="/catalog">Каталог</RouterLink>
        <template v-if="product.categoryName">
          <span class="crumb-sep">/</span>
          <span>{{ product.categoryName }}</span>
        </template>
      </nav>

      <div
        v-if="product.imageCount > 0"
        ref="galleryEl"
        class="gallery"
        @scroll.passive="onGalleryScroll"
      >
        <div class="gallery-track">
          <img
            v-for="index in product.imageCount"
            :key="index"
            :src="apiUrl(`api/products/${product.slug}/image/${index - 1}`)"
            :alt="`${product.name} — фото ${index}`"
            class="gallery-image"
            loading="lazy"
            @error="hideGalleryImage"
          />
        </div>
        <span v-if="product.imageCount > 1" class="gallery-count">
          {{ galleryIndex }} / {{ product.imageCount }}
        </span>
        <div v-if="product.imageCount > 1" class="gallery-dots">
          <span
            v-for="index in product.imageCount"
            :key="index"
            class="gallery-dot"
            :class="{ active: index === galleryIndex }"
          />
        </div>
      </div>

      <h1 class="title">{{ product.name }}</h1>
      <p v-if="product.sku" class="sku">Артикул: {{ product.sku }}</p>

      <div class="price-card">
        <div class="price-row">
          <span class="price">
            <template v-if="priceFrom && price">от </template>{{ rub(price) }}
            <template v-if="product.unit"> / {{ product.unit }}</template>
          </span>
          <span class="badge" :class="availabilityClass">
            {{ availabilityBadge }}
          </span>
        </div>
        <p v-if="noStore" class="hint-text">
          Товар можно заказать в любой точке сети.
        </p>
        <template v-else>
          <p v-if="!catalog.storeId.value" class="hint-text">
            Выберите магазин, чтобы увидеть точную цену и наличие.
          </p>
          <p v-if="product.availableStoresCount > 0" class="hint-text">
            Доступно в {{ product.availableStoresCount }}
            {{ storesWord(product.availableStoresCount) }} сети.
          </p>
        </template>

        <div
          v-if="maxQuantity > 0"
          class="buy-row"
          :class="{ compact: inList > 0 }"
        >
          <QuantityStepper
            :quantity="quantity"
            :max="maxQuantity"
            size="large"
            @change="(value) => (quantity = value)"
          />
          <button class="btn primary grow" type="button" @click="onMainButton">
            В корзину
          </button>
        </div>
        <p v-if="inList > 0" class="in-list">
          Уже в корзине: {{ inList }} шт.
          <RouterLink to="/selection">Открыть корзину →</RouterLink>
        </p>
        <button class="share-btn" type="button" @click="shareProduct">
          <AppIcon name="share" :size="15" :stroke-width="2" />
          Поделиться товаром
        </button>
      </div>

      <div v-if="product.description" class="section-title">
        <h2>Описание</h2>
      </div>
      <p v-if="product.description" class="description">
        {{ product.description }}
      </p>

      <div v-if="product.attributes.length > 0" class="section-title">
        <h2>Характеристики</h2>
      </div>
      <dl v-if="product.attributes.length > 0" class="specs">
        <template v-for="attribute in product.attributes" :key="attribute.code">
          <dt>{{ attribute.name }}</dt>
          <dd>{{ attribute.value }}</dd>
        </template>
      </dl>

      <div v-if="!noStore" class="section-title">
        <h2>Наличие по магазинам</h2>
      </div>
      <ul v-if="!noStore" class="offers">
        <li
          v-for="offer in product.offers"
          :key="offer.storeId"
          class="offer"
          :class="{
            current: offer.storeId === catalog.storeId.value,
            absent: availabilityCap(offer.availability) === 0,
          }"
        >
          <span class="offer-store">
            {{
              catalog.stores.value.find((store) => store.id === offer.storeId)
                ?.name ?? offer.storeId
            }}
          </span>
          <span class="offer-price">{{ rub(offer.price) }}</span>
          <span
            class="badge"
            :class="{
              ok: ['plenty', 'available'].includes(offer.availability),
              low: offer.availability === 'low',
              none: offer.availability === 'unavailable',
            }"
          >
            {{ AVAILABILITY_LABELS[offer.availability] }}
          </span>
        </li>
      </ul>

      <p class="legal-note">
        <span class="legal-badge">18+</span>
        Продажа, проверка возраста и оплата — только в магазине. Заявка на
        резерв не является онлайн-покупкой.
      </p>
    </article>
  </div>
</template>

<style scoped>
.loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-4);
}
.title-skeleton {
  height: 32px;
}
.gallery {
  position: relative;
  margin: var(--space-2) 0 var(--space-3);
  border-radius: var(--radius-card);
  overflow-x: auto;
  overflow-y: hidden;
  background: var(--tg-bg-secondary);
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}
.gallery::-webkit-scrollbar {
  display: none;
}
.gallery-track {
  display: flex;
}
.gallery-image {
  flex: 0 0 100%;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: contain;
  display: block;
  scroll-snap-align: center;
}
.gallery-count {
  position: absolute;
  right: 10px;
  top: 10px;
  background: rgb(0 0 0 / 60%);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  border-radius: 999px;
  padding: 3px 9px;
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
}
.gallery-dots {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 10px;
  display: flex;
  justify-content: center;
  gap: 5px;
  pointer-events: none;
}
.gallery-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: rgb(0 0 0 / 22%);
  transition: background var(--duration-fast) ease, width var(--duration-fast) ease;
}
.gallery-dot.active {
  background: #000;
  width: 16px;
}
.crumbs {
  font-size: 13px;
  color: var(--tg-hint);
  margin: var(--space-2) 0 6px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.crumb-sep {
  color: var(--tg-separator);
}
.title {
  font-size: 22px;
  font-weight: 800;
  line-height: 1.25;
  letter-spacing: -0.01em;
  margin: 0 0 4px;
}
.sku {
  font-size: 13px;
  color: var(--tg-hint);
  margin: 0 0 var(--space-3);
}
/* Главный коммерческий блок страницы: рамка + тень бренда. */
.price-card {
  background: var(--tg-section);
  border: 2px solid var(--brand-ink);
  border-radius: var(--radius-card);
  padding: var(--space-4);
  margin-bottom: var(--space-3);
  box-shadow: var(--shadow-hard);
}
.price-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.price {
  font-size: 26px;
  font-weight: 900;
  letter-spacing: -0.01em;
}
.buy-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-4);
}
.buy-row.compact {
  margin-top: var(--space-3);
}
.grow {
  flex: 1;
}
.in-list {
  margin: var(--space-3) 0 0;
  font-size: 14px;
  color: var(--tg-hint);
}
.in-list a {
  font-weight: 700;
  white-space: nowrap;
}
.share-btn {
  margin-top: var(--space-3);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: none;
  border: none;
  padding: 0;
  color: var(--tg-link);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.description {
  font-size: 15px;
  line-height: 1.6;
  color: var(--tg-text);
  margin: 0;
  white-space: pre-line;
}
.specs {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0 var(--space-3);
  margin: 0;
  font-size: 14px;
  background: var(--tg-section);
  border: 1px solid var(--tg-separator);
  border-radius: var(--radius-card);
  padding: var(--space-3) var(--space-4);
  box-shadow: var(--shadow-card);
}
.specs dt {
  color: var(--tg-hint);
  padding: 8px 0;
  border-bottom: 1px solid var(--tg-separator);
}
.specs dd {
  margin: 0;
  font-weight: 600;
  text-align: right;
  padding: 8px 0;
  border-bottom: 1px solid var(--tg-separator);
}
.specs dt:nth-last-of-type(1),
.specs dd:last-of-type {
  border-bottom: none;
}
/* Тёмная тема: рамки из текстового цвета, чтобы карточки не тонули. */
:root.dark .specs {
  border-color: color-mix(in srgb, var(--tg-text) 12%, transparent);
}
:root.dark .specs dt,
:root.dark .specs dd {
  border-bottom-color: color-mix(in srgb, var(--tg-text) 10%, transparent);
}
.offers {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.offer {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background: var(--tg-section);
  border: 1px solid var(--tg-separator);
  border-radius: var(--radius-control);
  padding: 11px 14px;
  font-size: 14px;
  box-shadow: var(--shadow-card);
}
:root.dark .offer {
  border-color: color-mix(in srgb, var(--tg-text) 12%, transparent);
}
.offer.current {
  border: 1.5px solid var(--brand-ink);
  box-shadow: var(--shadow-hard-sm);
}
.offer.absent {
  opacity: 0.55;
}
.offer-store {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.offer-price {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.legal-note {
  margin-top: var(--space-6);
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  color: var(--tg-hint);
  line-height: 1.5;
}
.legal-badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 34px;
  height: 22px;
  padding: 0 6px;
  border-radius: 7px;
  background: var(--tg-bg-secondary);
  border: 1.5px solid var(--tg-hint);
  color: var(--tg-hint);
  font-size: 12px;
  font-weight: 800;
}
</style>

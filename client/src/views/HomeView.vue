<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api } from "@/api/client";
import type { ProductListItemDto, PromoDto } from "@/lib/types";
import { storeLines } from "@/lib/format";
import { useCatalog } from "@/composables/useCatalog";
import { useTelegram } from "@/composables/useTelegram";
import AppIcon from "@/components/AppIcon.vue";
import PromoCard from "@/components/PromoCard.vue";
import ProductCard from "@/components/ProductCard.vue";

const catalog = useCatalog();
const { haptic } = useTelegram();

const promos = ref<PromoDto[] | null>(null);
const searchQuery = ref("");
/** Свежие поступления (30 дней с появления) — витрина у входа, чтобы путь к товару начинался с главной. */
const newest = ref<ProductListItemDto[]>([]);

onMounted(async () => {
  await catalog.loadMeta();
  try {
    const response = await api<{ items: PromoDto[] }>("/api/promos");
    promos.value = response.items.slice(0, 8);
  } catch {
    promos.value = [];
  }
  try {
    // Витрина новинок: только позиции, появившиеся в каталоге за 30 дней
    // (arrivedAt из истории синхронизации). Правки старых товаров в
    // МойСклад дату появления не меняют и сюда не попадают. shuffle —
    // случайный отбор при каждом открытии: ротация поступлений, а не
    // стабильный список (решение заказчика).
    const response = await api<{ items: ProductListItemDto[] }>(
      "/api/products?sort=newest&freshDays=30&shuffle=1&limit=10",
    );
    newest.value = response.items;
  } catch {
    newest.value = [];
  }
});

/** Топ-8 непустых категорий — компактная витрина вместо полной стены. */
const topCategories = computed(() =>
  catalog.topCategories.value
    .filter((category) => category.productCount > 0)
    .slice(0, 8),
);

function submitSearch(): void {
  const query = searchQuery.value.trim();
  if (!query) return;
  haptic("light");
  window.location.hash = `#/catalog?q=${encodeURIComponent(query)}`;
}
</script>

<template>
  <div>
    <section class="hero">
      <span class="hero-eyebrow">Каталог сети · 18+</span>
      <h1>Всё для <span class="accent">кальяна</span> — с резервом в магазине</h1>
      <p class="sub">
        {{
          catalog.meta.value
            ? `${catalog.meta.value.productsTotal.toLocaleString("ru-RU")} товаров · ${catalog.stores.value.length} магазинов · Саратов, Энгельс, Москва`
            : "Саратов · Энгельс · Москва"
        }}
      </p>
      <form class="search" @submit.prevent="submitSearch">
        <AppIcon name="search" :size="19" class="search-icon" />
        <input
          v-model="searchQuery"
          type="search"
          placeholder="Поиск: название, бренд, артикул…"
          enterkeyhint="search"
        />
      </form>
      <p v-if="catalog.selectedStore.value" class="store-line">
        <AppIcon name="pin" :size="13" :stroke-width="2" />
        Магазин:
        <b>{{ storeLines(catalog.selectedStore.value).title }}</b>
      </p>
    </section>

    <template v-if="promos && promos.length > 0">
      <div class="section-title">
        <h2>События и предложения</h2>
      </div>
      <div class="promo-row">
        <PromoCard v-for="promo in promos" :key="promo.id" :promo="promo" />
      </div>
    </template>

    <template v-if="newest.length > 0">
      <div class="section-title">
        <h2>Новинки</h2>
        <RouterLink class="link" to="/catalog">
          Весь каталог
          <AppIcon name="arrow-right" :size="13" :stroke-width="2.2" />
        </RouterLink>
      </div>
      <div class="new-row">
        <ProductCard
          v-for="product in newest"
          :key="product.id"
          :product="product"
          class="new-card"
        />
      </div>
    </template>

    <div class="section-title">
      <h2>Категории</h2>
      <RouterLink class="link" to="/catalog">
        Все
        <AppIcon name="arrow-right" :size="13" :stroke-width="2.2" />
      </RouterLink>
    </div>
    <div v-if="catalog.metaLoading.value" class="categories-skeleton">
      <span v-for="index in 6" :key="index" class="skeleton cat-skeleton" />
    </div>
    <div v-else class="categories">
      <RouterLink
        v-for="category in topCategories"
        :key="category.id"
        :to="`/catalog/${category.slug}`"
        class="category"
      >
        <span class="category-name">{{ category.name }}</span>
        <span class="category-count">{{
          category.productCount.toLocaleString("ru-RU")
        }}</span>
      </RouterLink>
    </div>
    <p v-if="catalog.metaError.value" class="hint-text">
      {{ catalog.metaError.value }}
    </p>

    <div class="section-title">
      <h2>Как это работает</h2>
    </div>
    <ol class="steps">
      <li>
        <span class="step-num">1</span>
        <span>Выберите магазин — цены и наличие зависят от точки.</span>
      </li>
      <li>
        <span class="step-num">2</span>
        <span>Соберите корзину кнопкой «+».</span>
      </li>
      <li>
        <span class="step-num">3</span>
        <span>Отправьте заявку на резерв — статус придёт в этот чат с ботом.</span>
      </li>
      <li>
        <span class="step-num">4</span>
        <span>Заберите покупку в магазине (18+, оплата на месте).</span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.hero {
  padding-top: var(--space-4);
}
.hero-eyebrow {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--tg-hint);
  background: var(--tg-bg-secondary);
  border-radius: 999px;
  padding: 5px 11px;
  margin-bottom: var(--space-3);
}
h1 {
  font-size: 27px;
  line-height: 1.15;
  margin: 0 0 var(--space-2);
  font-weight: 900;
  letter-spacing: -0.015em;
}
.accent {
  background: var(--brand-accent);
  color: #000;
  padding: 0 6px;
  border-radius: 7px;
  box-shadow: 2px 2px 0 0 rgba(0, 0, 0, 0.85);
  white-space: nowrap;
}
.sub {
  color: var(--tg-hint);
  font-size: 14px;
  margin: 0 0 var(--space-4);
}
.search {
  position: relative;
  display: flex;
  align-items: center;
}
.search-icon {
  position: absolute;
  left: 14px;
  color: var(--tg-hint);
  pointer-events: none;
}
.search input {
  width: 100%;
  font-family: inherit;
  font-size: 16px;
  color: var(--tg-text);
  background: var(--tg-bg-secondary);
  border: 1.5px solid transparent;
  border-radius: 12px;
  padding: 13px 16px 13px 44px;
  outline: none;
  transition: border-color var(--duration-fast) ease;
}
.search input:focus {
  border-color: var(--tg-separator);
  box-shadow: var(--focus-ring);
}
.search input::-webkit-search-cancel-button {
  -webkit-appearance: none;
}
.store-line {
  margin: var(--space-3) 0 0;
  font-size: 13px;
  color: var(--tg-hint);
  display: flex;
  align-items: center;
  gap: 5px;
}
.promo-row {
  display: flex;
  gap: var(--space-3);
  overflow-x: auto;
  padding-bottom: var(--space-2);
  scrollbar-width: none;
}
.promo-row::-webkit-scrollbar {
  display: none;
}
.new-row {
  display: flex;
  gap: var(--space-3);
  overflow-x: auto;
  padding-bottom: var(--space-2);
  scrollbar-width: none;
  scroll-snap-type: x proximity;
}
.new-row::-webkit-scrollbar {
  display: none;
}
.new-card {
  flex: 0 0 156px;
  scroll-snap-align: start;
}
.categories {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
}
.categories-skeleton {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
}
.cat-skeleton {
  height: 72px;
}
/* Плитка категории — как в «Бункере»: имя и счётчик, без лишнего. */
.category {
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: var(--tg-section);
  border: 1px solid var(--tg-separator);
  border-radius: var(--radius-card);
  padding: 12px 14px;
  color: inherit;
  text-decoration: none;
  box-shadow: var(--shadow-card);
  transition:
    border-color var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}
.category:active {
  transform: scale(0.98);
  border-color: var(--brand-ink);
}
/* Тёмная тема: рамка из текстового цвета, иначе плитки тонут в фоне. */
:root.dark .category {
  border-color: color-mix(in srgb, var(--tg-text) 14%, transparent);
}
.category-name {
  font-weight: 700;
  font-size: 14px;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.category-count {
  font-size: 12px;
  font-weight: 700;
  color: var(--tg-hint);
  font-variant-numeric: tabular-nums;
}
.steps {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.steps li {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  color: var(--tg-hint);
  font-size: 14px;
  line-height: 1.5;
}
.step-num {
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--brand-accent);
  color: #000;
  font-size: 13px;
  font-weight: 800;
  border-radius: 8px;
  box-shadow: inset 0 0 0 1.5px rgba(0, 0, 0, 0.85);
  margin-top: -1px;
}
</style>

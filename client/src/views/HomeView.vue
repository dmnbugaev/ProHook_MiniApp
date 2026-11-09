<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api } from "@/api/client";
import type { ProductListItemDto, PromoDto } from "@/lib/types";
import { useCatalog } from "@/composables/useCatalog";
import { useTelegram } from "@/composables/useTelegram";
import PromoCard from "@/components/PromoCard.vue";
import ProductCard from "@/components/ProductCard.vue";

const catalog = useCatalog();
const { haptic } = useTelegram();

const promos = ref<PromoDto[] | null>(null);
const searchQuery = ref("");
/** Свежие поступления — витрина у входа, чтобы путь к товару начинался с главной. */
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
    const response = await api<{ items: ProductListItemDto[] }>(
      "/api/products?sort=newest&limit=10",
    );
    newest.value = response.items;
  } catch {
    newest.value = [];
  }
});

const topCategories = computed(() => catalog.topCategories.value);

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
      <h1>Каталог сети <span class="accent">ПроХук</span></h1>
      <p class="sub">
        {{
          catalog.meta.value
            ? `${catalog.meta.value.productsTotal.toLocaleString("ru-RU")} товаров · ${catalog.stores.value.length} магазинов · Саратов, Энгельс, Москва`
            : "Саратов · Энгельс · Москва"
        }}
      </p>
      <form class="search" @submit.prevent="submitSearch">
        <input
          v-model="searchQuery"
          type="search"
          placeholder="Поиск: название, бренд, артикул…"
          enterkeyhint="search"
        />
      </form>
      <p v-if="catalog.selectedStore.value" class="store-line">
        Магазин:
        <b>{{ catalog.selectedStore.value.name }}</b>
      </p>
    </section>

    <template v-if="promos && promos.length > 0">
      <div class="section-title">
        <h2>Акции и предложения</h2>
      </div>
      <div class="promo-row">
        <PromoCard v-for="promo in promos" :key="promo.id" :promo="promo" />
      </div>
    </template>

    <template v-if="newest.length > 0">
      <div class="section-title">
        <h2>Новинки</h2>
        <RouterLink class="link" to="/catalog">Весь каталог →</RouterLink>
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
      <RouterLink class="link" to="/catalog">Все →</RouterLink>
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
        <span class="category-count">{{ category.productCount }}</span>
      </RouterLink>
    </div>
    <p v-if="catalog.metaError.value" class="hint-text">
      {{ catalog.metaError.value }}
    </p>

    <div class="section-title">
      <h2>Как это работает</h2>
    </div>
    <ol class="steps">
      <li>Выберите магазин — цены и наличие зависят от точки.</li>
      <li>Соберите корзину кнопкой «+».</li>
      <li>Отправьте заявку на резерв — статус придёт в этот чат с ботом.</li>
      <li>Заберите покупку в магазине (18+, оплата на месте).</li>
    </ol>
  </div>
</template>

<style scoped>
.hero {
  padding-top: var(--space-4);
}
h1 {
  font-size: 28px;
  line-height: 1.15;
  margin: 0 0 var(--space-2);
  font-weight: 900;
  letter-spacing: -0.01em;
}
.accent {
  background: var(--brand-accent);
  color: #000;
  padding: 0 5px;
  border-radius: 6px;
}
.sub {
  color: var(--tg-hint);
  font-size: 14px;
  margin: 0 0 var(--space-4);
}
.search input {
  width: 100%;
  font-family: inherit;
  font-size: 16px;
  color: var(--tg-text);
  background: var(--tg-bg-secondary);
  border: 1.5px solid transparent;
  border-radius: var(--radius-control);
  padding: 13px 16px;
  outline: none;
}
.search input:focus {
  border-color: var(--brand-accent-soft);
}
.store-line {
  margin: var(--space-3) 0 0;
  font-size: 13px;
  color: var(--tg-hint);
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
  flex: 0 0 150px;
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
  height: 64px;
}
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
  color: var(--tg-hint);
}
.steps {
  margin: 0;
  padding-left: 20px;
  color: var(--tg-hint);
  font-size: 14px;
  line-height: 1.7;
}
</style>

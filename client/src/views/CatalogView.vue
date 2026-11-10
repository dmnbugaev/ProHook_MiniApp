<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api } from "@/api/client";
import type { ProductsPageDto } from "@/lib/types";
import { useCatalog } from "@/composables/useCatalog";
import { useTelegram } from "@/composables/useTelegram";
import { storeLines } from "@/lib/format";
import { track } from "@/lib/events";
import AppIcon from "@/components/AppIcon.vue";
import ProductCard from "@/components/ProductCard.vue";

const props = defineProps<{ categorySlug?: string }>();

const route = useRoute();
const router = useRouter();
const catalog = useCatalog();
const { backButton, haptic } = useTelegram();

const q = ref(String(route.query.q ?? ""));
const sort = ref<"popular" | "price-asc" | "price-desc" | "name">("popular");
const availableOnly = ref(false);

const items = ref<ProductsPageDto["items"]>([]);
const total = ref(0);
const page = ref(1);
const pageCount = ref(1);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref<string | null>(null);
/** Подсказки «возможно, вы имели в виду» при пустой выдаче. */
const suggestions = ref<string[]>([]);

const activeCategory = computed(() =>
  props.categorySlug
    ? (catalog.meta.value?.categories ?? []).find(
        (category) => category.slug === props.categorySlug,
      ) ?? null
    : null,
);

const childCategories = computed(() => {
  const source = activeCategory.value
    ? catalog.childrenByParent.value.get(activeCategory.value.id) ?? []
    : catalog.topCategories.value;
  // Пустые подпапки не показываем чипами — они ведут в никуда.
  return source.filter((category) => category.productCount > 0);
});

const heading = computed(() => {
  if (q.value.trim()) return `Поиск: ${q.value.trim()}`;
  return activeCategory.value?.name ?? "Каталог";
});

const SORT_LABELS: Record<string, string> = {
  popular: "Популярные",
  "price-asc": "Сначала дешёвые",
  "price-desc": "Сначала дорогие",
  name: "По названию",
};

async function fetchPage(nextPage: number, append: boolean): Promise<void> {
  if (append) loadingMore.value = true;
  else loading.value = true;
  error.value = null;
  try {
    const params = new URLSearchParams();
    if (q.value.trim()) params.set("q", q.value.trim());
    if (props.categorySlug) params.set("category", props.categorySlug);
    if (catalog.storeId.value) params.set("storeId", catalog.storeId.value);
    if (sort.value !== "popular") params.set("sort", sort.value);
    if (availableOnly.value) params.set("available", "1");
    params.set("page", String(nextPage));
    params.set("limit", "20");
    const response = await api<ProductsPageDto>(`/api/products?${params}`);
    if (append) items.value.push(...response.items);
    else items.value = response.items;
    total.value = response.total;
    page.value = response.page;
    pageCount.value = response.pageCount;
    if (!append) {
      suggestions.value = response.suggestions ?? [];
      if (total.value === 0 && q.value.trim()) {
        track("search_empty", { q: q.value.trim().slice(0, 64) });
      }
    }
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : "Не удалось загрузить товары";
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

function applySuggestion(value: string): void {
  haptic("light");
  q.value = value;
}

function reload(): void {
  void fetchPage(1, false);
}

watch(
  () => [props.categorySlug, catalog.storeId.value, sort.value, availableOnly.value],
  () => {
    if (catalog.metaLoading.value) return;
    reload();
  },
);

watch(
  q,
  (value, previous, onCleanup) => {
    if (value === previous) return;
    const timer = setTimeout(reload, 350);
    onCleanup(() => clearTimeout(timer));
  },
);

watch(
  () => route.query.q,
  (value) => {
    q.value = String(value ?? "");
  },
  { immediate: true },
);

onMounted(async () => {
  await catalog.loadMeta();
  reload();
  if (backButton) {
    backButton.show();
    backButton.onClick(() => router.back());
  }
});

function loadMore(): void {
  haptic("light");
  void fetchPage(page.value + 1, true);
}

function openCategory(slug?: string): void {
  haptic("light");
  if (slug) router.push(`/catalog/${slug}`);
  else router.push("/catalog");
}
</script>

<template>
  <div>
    <div class="toolbar">
      <h1 class="heading">{{ heading }}</h1>
    </div>

    <form class="search" @submit.prevent="reload">
      <AppIcon name="search" :size="19" class="search-icon" />
      <input
        v-model="q"
        type="search"
        placeholder="Поиск: название, бренд, артикул…"
        enterkeyhint="search"
      />
    </form>

    <div class="chip-row">
      <button
        v-if="activeCategory"
        type="button"
        class="chip"
        @click="openCategory(undefined)"
      >
        ← Все категории
      </button>
      <button
        v-for="category in childCategories"
        :key="category.id"
        type="button"
        class="chip"
        :class="{ active: activeCategory?.id === category.id }"
        @click="openCategory(category.slug)"
      >
        {{ category.name }}
        <span class="chip-count">{{ category.productCount }}</span>
      </button>
    </div>

    <div class="meta-row">
      <label class="available-toggle">
        <input v-model="availableOnly" type="checkbox" />
        <span>Только в наличии</span>
      </label>
      <select v-model="sort" class="sort" aria-label="Сортировка">
        <option v-for="(label, value) in SORT_LABELS" :key="value" :value="value">
          {{ label }}
        </option>
      </select>
    </div>
    <p class="meta-hint hint-text">
      {{ total > 0 ? `${total.toLocaleString("ru-RU")} товаров` : "" }}
      {{
        catalog.selectedStore.value
          ? `· ${storeLines(catalog.selectedStore.value).title}`
          : "· цены всех магазинов"
      }}
    </p>

    <p v-if="error" class="hint-text error">{{ error }}</p>

    <div v-if="loading" class="grid-skeleton">
      <span v-for="index in 6" :key="index" class="skeleton" />
    </div>

    <template v-else>
      <div v-if="items.length === 0" class="empty-state">
        <div class="icon"><AppIcon name="search-x" :size="30" /></div>
        <p v-if="q">По запросу «{{ q }}» ничего не нашлось.</p>
        <p v-else>В этой категории пока нет товаров.</p>
        <div v-if="q && suggestions.length > 0" class="suggest">
          <p class="hint-text">Возможно, вы имели в виду:</p>
          <div class="chip-row">
            <button
              v-for="suggestion in suggestions"
              :key="suggestion"
              type="button"
              class="chip"
              @click="applySuggestion(suggestion)"
            >
              {{ suggestion }}
            </button>
          </div>
        </div>
        <button class="btn quiet small" type="button" @click="openCategory(undefined)">
          Все категории
        </button>
      </div>

      <div v-else class="grid">
        <ProductCard
          v-for="product in items"
          :key="product.id"
          :product="product"
        />
      </div>

      <button
        v-if="page < pageCount"
        class="btn quiet block load-more"
        type="button"
        :disabled="loadingMore"
        @click="loadMore"
      >
        {{ loadingMore ? "Загружаю…" : "Показать ещё" }}
      </button>
    </template>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding-top: var(--space-2);
}
.heading {
  font-size: 22px;
  font-weight: 900;
  margin: 0;
  letter-spacing: -0.01em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin: var(--space-2) 0 var(--space-1);
}
.available-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--tg-text);
  cursor: pointer;
  min-height: 38px;
}
.available-toggle input {
  width: 18px;
  height: 18px;
  accent-color: var(--brand-ink);
  flex-shrink: 0;
}
.meta-hint {
  margin: 0 0 var(--space-2);
  min-height: 16px;
}
.suggest {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-3) 0;
}
.suggest .chip-row {
  justify-content: center;
  flex-wrap: wrap;
}
.search {
  position: relative;
  display: flex;
  align-items: center;
  margin: var(--space-3) 0 var(--space-1);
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
  padding: 12px 16px 12px 44px;
  outline: none;
  transition: border-color var(--duration-fast) ease;
}
.search input:focus {
  border-color: var(--brand-accent-soft);
  box-shadow: var(--focus-ring);
}
.search input::-webkit-search-cancel-button {
  -webkit-appearance: none;
}
.chip-count {
  opacity: 0.55;
  margin-left: 4px;
  font-size: 12px;
}
.sort {
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--tg-text);
  background: var(--tg-bg-secondary);
  border: 1.5px solid transparent;
  border-radius: var(--radius-control);
  padding: 9px 10px;
  outline: none;
}
.error {
  color: #ff3b30;
}
/* Сетка каталога — как в мини-приложении «Бункера»: две колонки
   безрамочных карточек, фото-окна задают ритм. */
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: var(--space-3);
  row-gap: var(--space-5);
}
.grid-skeleton {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}
.grid-skeleton .skeleton {
  min-height: 250px;
}
.load-more {
  margin-top: var(--space-4);
}
</style>

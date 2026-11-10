<script setup lang="ts">
import { computed } from "vue";
import {
  AVAILABILITY_LABELS,
  availabilityCap,
  rub,
  type Availability,
} from "@/lib/format";
import type { ProductListItemDto } from "@/lib/types";
import { useSelection } from "@/composables/useSelection";
import { apiUrl } from "@/api/client";
import { useTelegram } from "@/composables/useTelegram";
import { track } from "@/lib/events";
import AppIcon from "@/components/AppIcon.vue";

/**
 * Карточка товара каталога — безрамочная (по образцу мини-приложения
 * «Бункера»): фото-окно строит сетку, текст ниже без коробки, действие —
 * жёлтая кнопка во всю ширину, прижатая к низу. Фирменные цвета ПроХука.
 */
const props = defineProps<{ product: ProductListItemDto }>();

const selection = useSelection();
const { haptic, hapticNotify } = useTelegram();

const price = computed(() => props.product.offer?.price ?? props.product.minPrice);
const priceFrom = computed(() => !props.product.offer?.price);
const availability = computed<Availability>(() => props.product.availability);
const soldOut = computed(() => availabilityCap(availability.value) === 0);
const inList = computed(() => selection.quantityOf(props.product.id));

/** Монограмма — первая буква названия для товара без фото. */
const monogram = computed(() => {
  const letter = props.product.name.trim().match(/[a-zа-яё]/i);
  return (letter?.[0] ?? "?").toLocaleUpperCase("ru");
});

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

function addToSelection(): void {
  const result = selection.add(
    {
      id: props.product.id,
      slug: props.product.slug,
      name: props.product.name,
      sku: props.product.sku,
      unit: props.product.unit,
      price: price.value,
    },
    1,
    availability.value,
  );
  if (result.ok) {
    haptic("medium");
    hapticNotify("success");
    track("add_to_list", { slug: props.product.slug.slice(0, 64) });
  }
}

function hideImage(event: Event): void {
  const target = event.target as HTMLElement | null;
  if (target) target.style.display = "none";
}
</script>

<template>
  <article class="product" :class="{ 'product--soon': soldOut }">
    <RouterLink :to="`/product/${product.slug}`" class="visual">
      <span class="plate" aria-hidden="true">
        <span v-if="!product.hasImage" class="glyph">{{ monogram }}</span>
      </span>
      <img
        v-if="product.hasImage"
        :src="apiUrl(`api/products/${product.slug}/image/0`)"
        :alt="product.name"
        class="photo"
        loading="lazy"
        @error="hideImage"
      />
      <span v-if="soldOut" class="soon">Нет в наличии</span>
    </RouterLink>
    <div class="body">
      <!-- Строки тела резервируют высоту: карточки в сетке ровные. -->
      <p class="category">
        {{ product.categoryName || "\u00A0" }}
      </p>
      <h3 class="name">
        <RouterLink :to="`/product/${product.slug}`">{{ product.name }}</RouterLink>
      </h3>
      <p class="availability" :class="availabilityClass">
        {{ AVAILABILITY_LABELS[availability] }}
      </p>
      <p class="price">
        <template v-if="priceFrom && price">от </template>{{ rub(price)
        }}<span v-if="product.unit" class="price-unit"> / {{ product.unit }}</span>
      </p>
      <RouterLink
        v-if="inList > 0"
        to="/selection"
        class="select select--active"
      >
        <AppIcon name="check" :size="14" :stroke-width="2.8" />
        В корзине<template v-if="inList > 1"> · {{ inList }}</template>
      </RouterLink>
      <button
        v-else-if="!soldOut"
        type="button"
        class="select"
        @click.stop="addToSelection"
      >
        <AppIcon name="plus" :size="15" :stroke-width="2.4" />
        В корзину
      </button>
      <span v-else class="select select--disabled" aria-hidden="true">
        Нет в наличии
      </span>
    </div>
  </article>
</template>

<style scoped>
.product {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
/* Фото-окно строит сетку: квадрат, лёгкая подложка, скругление. */
.visual {
  position: relative;
  display: block;
  aspect-ratio: 1;
  border-radius: var(--radius-card);
  overflow: hidden;
  background: var(--tg-bg-secondary);
  border: 1px solid var(--tg-separator);
}
/* В тёмной теме сепаратор Telegram почти чёрный — окно сливается с фоном. */
:root.dark .visual {
  border-color: color-mix(in srgb, var(--tg-text) 14%, transparent);
}
.photo {
  position: relative;
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}
.plate {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.glyph {
  font-size: 44px;
  font-weight: 900;
  color: color-mix(in srgb, var(--tg-hint) 45%, transparent);
  line-height: 1;
  user-select: none;
}
/* Плашка поверх фото: только «Нет в наличии». */
.soon {
  position: absolute;
  left: 8px;
  bottom: 8px;
  background: rgb(0 0 0 / 78%);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  border-radius: 7px;
  padding: 3px 9px;
}
.product--soon .visual {
  opacity: 0.82;
}
.body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: var(--space-2);
  flex: 1;
}
.category {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--tg-hint);
  min-height: 15px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.name {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.35;
  min-height: 2.7em;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.name a {
  color: inherit;
  text-decoration: none;
}
.availability {
  margin: 0;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--tg-hint);
  display: flex;
  align-items: center;
  gap: 5px;
  min-height: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.availability::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
  flex-shrink: 0;
}
.availability.ok {
  color: #1e8e3e;
}
.availability.low {
  color: #b25000;
}
.availability.none {
  color: #c1271d;
}
:root.dark .availability.ok {
  color: #5ce27f;
}
:root.dark .availability.low {
  color: #ffb25e;
}
:root.dark .availability.none {
  color: #ff7a70;
}
.price {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.01em;
  color: var(--tg-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.price-unit {
  font-weight: 400;
  color: var(--tg-hint);
}
/* Действие — во всю ширину карточки, прижато к низу: сетка ровная.
   «В корзину» — фирменная жёлтая с чёрной рамкой и тенью-подложкой;
   «В корзине» — инверсия бренда: чёрное поле, жёлтый текст. */
.select {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
  margin-top: auto;
  padding: 8px 12px;
  border: 2px solid rgba(0, 0, 0, 0.85);
  border-radius: var(--radius-control);
  background: var(--brand-accent);
  color: #000;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  text-decoration: none;
  box-shadow: var(--shadow-hard-sm);
  transition:
    transform var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease;
}
.select:active {
  transform: translate(2px, 2px);
  box-shadow: none;
}
.select--active {
  background: #000;
  border-color: #000;
  color: var(--brand-accent);
  box-shadow: none;
}
:root.dark .select--active {
  border-color: #fff;
}
.select--disabled {
  background: transparent;
  border-color: var(--tg-separator);
  color: var(--tg-hint);
  box-shadow: none;
  cursor: default;
}
</style>

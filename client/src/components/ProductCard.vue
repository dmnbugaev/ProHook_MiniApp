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

const props = defineProps<{ product: ProductListItemDto }>();

const selection = useSelection();
const { haptic, hapticNotify } = useTelegram();

const price = computed(() => props.product.offer?.price ?? props.product.minPrice);
const priceFrom = computed(() => !props.product.offer);
const availability = computed<Availability>(
  () => props.product.offer?.availability ?? "unknown",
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

const inList = computed(() => selection.quantityOf(props.product.id));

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
  <article class="product">
    <RouterLink :to="`/product/${product.slug}`" class="thumb-link">
      <img
        v-if="product.hasImage"
        :src="apiUrl(`api/products/${product.slug}/image/0`)"
        :alt="product.name"
        class="thumb"
        loading="lazy"
        @error="hideImage"
      />
      <span v-if="!product.hasImage" class="thumb placeholder" aria-hidden="true">
        📦
      </span>
    </RouterLink>
    <RouterLink :to="`/product/${product.slug}`" class="info">
      <span class="name">{{ product.name }}</span>
      <span v-if="product.categoryName" class="category">
        {{ product.categoryName }}
      </span>
      <span class="bottom">
        <span class="price">
          <template v-if="priceFrom && price">от </template>{{ rub(price) }}
          <template v-if="product.unit"> / {{ product.unit }}</template>
        </span>
        <span class="badge" :class="availabilityClass">
          {{ AVAILABILITY_LABELS[availability] }}
          <template v-if="inList"> · в корзине {{ inList }} шт.</template>
        </span>
      </span>
    </RouterLink>
    <button
      v-if="availabilityCap(availability) > 0"
      class="add"
      type="button"
      :aria-label="`Добавить ${product.name} в корзину`"
      @click.stop="addToSelection"
    >
      +
    </button>
    <span v-else class="add disabled" aria-hidden="true">—</span>
  </article>
</template>

<style scoped>
.product {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  background: var(--tg-section);
  border: 1px solid var(--tg-separator);
  border-radius: var(--radius-card);
  padding: 10px;
}
.thumb-link {
  flex-shrink: 0;
  width: 64px;
  height: 64px;
  border-radius: var(--radius-control);
  overflow: hidden;
  background: var(--tg-bg-secondary);
}
.thumb {
  width: 64px;
  height: 64px;
  object-fit: cover;
  display: block;
}
.thumb.placeholder {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  opacity: 0.5;
}
.info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: inherit;
  text-decoration: none;
}
.name {
  font-weight: 600;
  font-size: 15px;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.category {
  font-size: 12px;
  color: var(--tg-hint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: 2px;
}
.price {
  font-weight: 800;
  font-size: 15px;
  white-space: nowrap;
}
.add {
  align-self: flex-start;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--brand-ink);
  border-radius: var(--radius-control);
  background: var(--brand-accent);
  color: #000;
  font-size: 22px;
  font-weight: 800;
  line-height: 1;
  cursor: pointer;
}
.add:active {
  transform: scale(0.94);
}
.add.disabled {
  background: var(--tg-bg-secondary);
  border-color: var(--tg-separator);
  color: var(--tg-hint);
}
</style>

<script setup lang="ts">
import { useRoute } from "vue-router";

defineProps<{ selectionCount: number }>();

const route = useRoute();

const tabs = [
  { name: "home", match: ["home"], to: "/", label: "Главная", icon: "🏠" },
  { name: "catalog", match: ["catalog", "catalog-category"], to: "/catalog", label: "Каталог", icon: "🛍" },
  { name: "selection", match: ["selection"], to: "/selection", label: "Корзина", icon: "🛒" },
  { name: "orders", match: ["orders"], to: "/orders", label: "Заявки", icon: "📝" },
  { name: "stores", match: ["stores"], to: "/stores", label: "Магазины", icon: "📍" },
];
</script>

<template>
  <nav class="bottom-nav">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.name"
      :to="tab.to"
      class="tab"
      :class="{ active: tab.match.includes(String(route.name)) }"
    >
      <span class="icon">
        {{ tab.icon }}
        <span
          v-if="tab.name === 'selection' && selectionCount > 0"
          class="counter"
        >
          {{ selectionCount }}
        </span>
      </span>
      <span class="label">{{ tab.label }}</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.bottom-nav {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 20;
  display: flex;
  justify-content: space-around;
  background: var(--tg-bg);
  border-top: 1px solid var(--tg-separator);
  padding-bottom: env(safe-area-inset-bottom);
}
.tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 0 6px;
  color: var(--tg-hint);
  font-size: 10px;
  font-weight: 600;
  text-decoration: none;
}
.tab.active {
  color: var(--tg-text);
}
.icon {
  position: relative;
  font-size: 20px;
  line-height: 1;
}
.counter {
  position: absolute;
  top: -6px;
  right: -12px;
  background: var(--brand-accent);
  color: #000;
  border: 1.5px solid var(--brand-ink);
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  min-width: 18px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
}
</style>

<script setup lang="ts">
import { useRoute } from "vue-router";
import AppIcon, { type IconName } from "@/components/AppIcon.vue";

defineProps<{ selectionCount: number }>();

const route = useRoute();

const tabs: { name: string; match: string[]; to: string; label: string; icon: IconName }[] = [
  { name: "home", match: ["home"], to: "/", label: "Главная", icon: "home" },
  { name: "catalog", match: ["catalog", "catalog-category"], to: "/catalog", label: "Каталог", icon: "grid" },
  { name: "selection", match: ["selection"], to: "/selection", label: "Корзина", icon: "cart" },
  { name: "orders", match: ["orders"], to: "/orders", label: "Заявки", icon: "receipt" },
  { name: "stores", match: ["stores"], to: "/stores", label: "Магазины", icon: "pin" },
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
        <AppIcon :name="tab.icon" :size="22" />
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
  /* Матовая панель: контент прокручивается «сквозь» навигацию. */
  background: color-mix(in srgb, var(--tg-bg) 82%, transparent);
  -webkit-backdrop-filter: blur(16px) saturate(1.4);
  backdrop-filter: blur(16px) saturate(1.4);
  border-top: 1px solid var(--tg-separator);
  padding-bottom: env(safe-area-inset-bottom);
}
.tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 9px 0 7px;
  color: var(--tg-hint);
  font-size: 10px;
  font-weight: 600;
  text-decoration: none;
  transition: color var(--duration-fast) ease;
}
.tab:active {
  color: var(--tg-text);
}
.icon {
  position: relative;
  width: 40px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  transition: background var(--duration-fast) ease;
}
/* Активная вкладка — фирменный жёлтый маркер за иконкой. */
.tab.active {
  color: var(--tg-text);
}
.tab.active .icon {
  background: var(--brand-accent);
  box-shadow: inset 0 0 0 1.5px rgba(0, 0, 0, 0.85);
}
.counter {
  position: absolute;
  top: -5px;
  right: -2px;
  background: var(--brand-accent);
  color: #000;
  border: 1.5px solid var(--brand-ink);
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  min-width: 17px;
  height: 17px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
}
</style>

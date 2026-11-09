<script setup lang="ts">
import { ref } from "vue";
import { useCatalog } from "@/composables/useCatalog";
import AppIcon from "@/components/AppIcon.vue";
import StorePickerSheet from "@/components/StorePickerSheet.vue";

const catalog = useCatalog();
const pickerOpen = ref(false);
</script>

<template>
  <header class="header">
    <RouterLink to="/" class="brand">
      ПРО<span class="brand-accent">ХУК</span>
    </RouterLink>
    <button class="city" type="button" @click="pickerOpen = true">
      <AppIcon name="pin" :size="15" :stroke-width="2" class="city-pin" />
      <span class="city-name">{{
        catalog.selectedCity.value?.name ?? "Все города"
      }}</span>
      <AppIcon name="chevron-down" :size="13" :stroke-width="2.2" class="city-caret" />
    </button>
  </header>
  <StorePickerSheet v-model:open="pickerOpen" />
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  max-width: 640px;
  width: 100%;
  margin: 0 auto;
  padding: calc(var(--space-3) + env(safe-area-inset-top)) var(--space-4)
    var(--space-3);
  /* Матовая шапка: страница мягко просвечивает при прокрутке. */
  background: color-mix(in srgb, var(--tg-bg) 82%, transparent);
  -webkit-backdrop-filter: blur(16px) saturate(1.4);
  backdrop-filter: blur(16px) saturate(1.4);
  border-bottom: 1px solid var(--tg-separator);
}
.brand {
  font-size: 21px;
  font-weight: 900;
  letter-spacing: 0.02em;
  color: var(--tg-text);
  text-decoration: none;
  line-height: 1;
}
.brand-accent {
  display: inline-block;
  background: var(--brand-accent);
  color: #000;
  padding: 2px 6px;
  border-radius: 7px;
  margin-left: 3px;
  box-shadow: 2px 2px 0 0 rgba(0, 0, 0, 0.85);
}
.city {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: var(--tg-bg-secondary);
  color: var(--tg-text);
  border: none;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  padding: 8px 12px;
  cursor: pointer;
  transition: transform var(--duration-fast) ease;
}
.city:active {
  transform: scale(0.95);
}
.city-pin {
  color: var(--tg-hint);
}
.city-caret {
  color: var(--tg-hint);
}
</style>

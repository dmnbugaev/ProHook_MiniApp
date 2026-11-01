<script setup lang="ts">
import { ref } from "vue";
import { useCatalog } from "@/composables/useCatalog";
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
      <span class="city-name">{{
        catalog.selectedCity.value?.name ?? "Все города"
      }}</span>
      <span class="city-caret">▾</span>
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
  padding: calc(var(--space-3) + env(safe-area-inset-top)) var(--space-4)
    var(--space-3);
  background: var(--tg-bg);
  border-bottom: 1px solid var(--tg-separator);
}
.brand {
  font-size: 22px;
  font-weight: 900;
  letter-spacing: 0.02em;
  color: var(--tg-text);
  text-decoration: none;
}
.brand-accent {
  background: var(--brand-accent);
  color: #000;
  padding: 0 4px;
  border-radius: 4px;
  margin-left: 2px;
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
  font-size: 14px;
  font-weight: 600;
  padding: 7px 12px;
  cursor: pointer;
}
.city-caret {
  font-size: 10px;
  color: var(--tg-hint);
}
</style>

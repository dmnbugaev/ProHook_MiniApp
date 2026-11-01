<script setup lang="ts">
import { computed, watch } from "vue";
import { useRoute } from "vue-router";
import { useTelegram } from "@/composables/useTelegram";
import { useAge } from "@/composables/useAge";
import { useSelection } from "@/composables/useSelection";
import { loadMeta } from "@/composables/useCatalog";
import { ensureLogin } from "@/api/client";
import AppHeader from "@/components/AppHeader.vue";
import BottomNav from "@/components/BottomNav.vue";
import AgeGate from "@/components/AgeGate.vue";

const route = useRoute();
const { state: telegramState } = useTelegram();
const { confirmed } = useAge();
const selection = useSelection();

watch(
  () => telegramState.colorScheme,
  (scheme) => {
    document.documentElement.classList.toggle("dark", scheme === "dark");
  },
  { immediate: true },
);

// Стартовая инициализация: авторизация и метаданные каталога.
void ensureLogin().catch(() => undefined);
void loadMeta();

const showChrome = computed(() => route.name !== undefined);
</script>

<template>
  <div class="app-shell">
    <AppHeader v-if="showChrome" />
    <main class="page">
      <!-- Мгновенная смена экранов: без Transition, чтобы навигация
           не зависела от requestAnimationFrame в троттляемых webview. -->
      <RouterView />
    </main>
    <BottomNav
      v-if="showChrome"
      :selection-count="selection.count.value"
    />
    <AgeGate v-if="!confirmed" />
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}
</style>

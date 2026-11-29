<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useTelegram } from "@/composables/useTelegram";
import { useAge } from "@/composables/useAge";
import { useSelection } from "@/composables/useSelection";
import { loadMeta } from "@/composables/useCatalog";
import { ensureLogin } from "@/api/client";
import { track } from "@/lib/events";
import AppHeader from "@/components/AppHeader.vue";
import BottomNav from "@/components/BottomNav.vue";
import AgeGate from "@/components/AgeGate.vue";
import ConsentGate from "@/components/ConsentGate.vue";
import AppIcon from "@/components/AppIcon.vue";

const route = useRoute();
const router = useRouter();
const { tg, state: telegramState, openLink } = useTelegram();
const { confirmed } = useAge();
const selection = useSelection();
const authFailed = ref(false);

watch(
  () => telegramState.colorScheme,
  (scheme) => {
    document.documentElement.classList.toggle("dark", scheme === "dark");
  },
  { immediate: true },
);

// Стартовая инициализация: авторизация и метаданные каталога.
void ensureLogin().catch(() => {
  authFailed.value = true;
});
void loadMeta();

onMounted(() => {
  track("app_open");
  // Прямая ссылка на товар (t.me/<bot>/app?startapp=p_<slug>) — из
  // «Поделиться» или кнопок бота: открываем карточку сразу.
  const startParam = (
    tg?.initDataUnsafe as { start_param?: string } | undefined
  )?.start_param;
  const deepLink = /^p[_-]([a-z0-9-]+)$/i.exec(String(startParam ?? "").trim());
  if (deepLink) router.replace(`/product/${deepLink[1]}`);
});

const showChrome = computed(() => route.name !== undefined);

function openBot(): void {
  openLink("https://t.me/prohook_app_bot");
}

function reload(): void {
  window.location.reload();
}
</script>

<template>
  <div class="app-shell">
    <AppHeader v-if="showChrome" />
    <main class="page">
      <!-- Мини-приложение работает только внутри Telegram: вне клиента
           авторизация initData невозможна (прод без DEV_MODE). -->
      <div v-if="authFailed && !telegramState.insideTelegram" class="telegram-only">
        <div class="card">
          <div class="icon"><AppIcon name="bot" :size="34" /></div>
          <h1>Приложение работает в Telegram</h1>
          <p>
            Каталог ПроХук открывается внутри Telegram — по кнопке бота
            @prohook_app_bot.
          </p>
          <button class="btn primary block" type="button" @click="openBot">
            Открыть @prohook_app_bot
          </button>
        </div>
      </div>
      <!-- Внутри Telegram, но авторизация не прошла — предлагаем повтор. -->
      <div v-else-if="authFailed" class="telegram-only">
        <div class="card">
          <div class="icon"><AppIcon name="frown" :size="34" /></div>
          <h1>Не удалось войти</h1>
          <p>
            Telegram не передал данные сессии. Закройте и откройте
            приложение снова — обычно этого достаточно.
          </p>
          <button class="btn primary block" type="button" @click="reload">
            Попробовать снова
          </button>
        </div>
      </div>
      <RouterView v-else />
    </main>
    <BottomNav
      v-if="showChrome && !(authFailed && !telegramState.insideTelegram)"
      :selection-count="selection.count.value"
    />
    <AgeGate v-if="!confirmed" />
    <ConsentGate />
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}
.telegram-only {
  display: flex;
  justify-content: center;
  padding-top: 12vh;
}
.telegram-only .card {
  max-width: 360px;
  width: 100%;
  text-align: center;
  border: 2px solid var(--brand-ink);
  box-shadow: var(--shadow-hard);
}
.telegram-only .icon {
  width: 64px;
  height: 64px;
  margin: 0 auto var(--space-3);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 18px;
  background: var(--tg-bg-secondary);
  color: var(--tg-hint);
}
.telegram-only h1 {
  font-size: 20px;
  margin: 0 0 var(--space-2);
}
.telegram-only p {
  color: var(--tg-hint);
  font-size: 14px;
  line-height: 1.55;
  margin: 0 0 var(--space-4);
}
</style>

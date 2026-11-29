<script setup lang="ts">
/**
 * Баннер согласия на аналитические cookie (152-ФЗ) — единственный для
 * приложения; согласие хранится в localStorage (в webview Telegram cookie
 * ненадёжны). «Принять» включает счётчик Метрики, «Нет, спасибо» сохраняет
 * отказ — счётчик не грузится вовсе.
 *
 * Подключение счётчика: initCounter вызывается из main.ts после
 * router.isReady() — но раньше решения баннера. Поэтому при согласии,
 * данном после монтирования, вызываем initCounter здесь (watch по решению;
 * location к этому моменту уже очищен роутером от данных Telegram).
 *
 * Юридический охват — политика основного сайта: web.прохук.рф/privacy#cookies.
 * Отзыв: отдельной кнопки нет (нет постоянного футера) — сброс согласия
 * выполняется очисткой данных сайта в Telegram (Настройки → Данные →
 * Очистить кэш веб-приложений) или удалением ключа `prohook-mini-consent`
 * в localStorage; после этого баннер показывается заново.
 */
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  readConsent,
  writeConsent,
  isCounterAllowed,
  counterActive,
  initCounter,
} from "@/lib/metrika";

const router = useRouter();
/** null = решение ещё не принято (баннер открыт). */
const decision = ref<boolean | null>(readConsent()?.analytics ?? null);
const visible = computed(() => decision.value === null);

function accept(): void {
  writeConsent(true);
  decision.value = true;
}

function decline(): void {
  writeConsent(false);
  decision.value = false;
}

// Согласие дано после монтирования (initCounter в main.ts уже отработал
// впустую): подключаем счётчик как только роутер готов.
watch(decision, (value) => {
  if (value !== true || !isCounterAllowed() || counterActive()) return;
  void router.isReady().then(() => initCounter(router));
});

const policyUrl = "https://web.xn--j1ahceql.xn--p1ai/privacy#cookies";
</script>

<template>
  <transition name="consent-slide">
    <div
      v-if="visible"
      class="consent"
      role="region"
      aria-label="Использование файлов cookie"
    >
      <p class="consent__text">
        Мы используем файлы cookie: аналитические (Яндекс Метрика) — только
        с вашего согласия,
        <a :href="policyUrl" target="_blank" rel="noopener noreferrer"
          >подробнее</a
        >.
      </p>
      <div class="consent__actions">
        <button class="btn primary small" type="button" @click="accept">
          Принять
        </button>
        <button class="btn quiet small" type="button" @click="decline">
          Нет, спасибо
        </button>
      </div>
    </div>
  </transition>
</template>

<style scoped>
.consent {
  position: fixed;
  left: var(--space-3);
  right: var(--space-3);
  bottom: calc(var(--space-3) + env(safe-area-inset-bottom));
  z-index: 90;
  display: grid;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  background: var(--tg-section);
  border: 2px solid var(--brand-ink);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-hard-sm);
}
.consent__text {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--tg-text);
}
.consent__text a {
  color: var(--tg-link);
}
.consent__actions {
  display: flex;
  gap: var(--space-2);
}
/* Переход появления — как fade основного приложения. */
.consent-slide-enter-active,
.consent-slide-leave-active {
  transition:
    transform var(--duration-normal) ease,
    opacity var(--duration-normal) ease;
}
.consent-slide-enter-from,
.consent-slide-leave-to {
  transform: translateY(16px);
  opacity: 0;
}
</style>

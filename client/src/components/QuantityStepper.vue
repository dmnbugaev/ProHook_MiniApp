<script setup lang="ts">
import { useTelegram } from "@/composables/useTelegram";
import AppIcon from "@/components/AppIcon.vue";

defineProps<{
  quantity: number;
  max: number;
  size?: "normal" | "large";
}>();

const emit = defineEmits<{ change: [quantity: number] }>();
const { haptic } = useTelegram();

function step(delta: number, max: number, current: number): void {
  const next = current + delta;
  if (next < 1 || next > max) return;
  haptic("light");
  emit("change", next);
}
</script>

<template>
  <div class="stepper" :class="size">
    <button
      type="button"
      class="step"
      :disabled="quantity <= 1"
      aria-label="Уменьшить"
      @click="step(-1, max, quantity)"
    >
      <AppIcon name="minus" :size="size === 'large' ? 18 : 15" :stroke-width="2.4" />
    </button>
    <span class="value">{{ quantity }}</span>
    <button
      type="button"
      class="step"
      :disabled="quantity >= max"
      aria-label="Увеличить"
      @click="step(1, max, quantity)"
    >
      <AppIcon name="plus" :size="size === 'large' ? 18 : 15" :stroke-width="2.4" />
    </button>
  </div>
</template>

<style scoped>
/* Монолитная пилюля: рамка общая, кнопки внутри. */
.stepper {
  display: inline-flex;
  align-items: stretch;
  border: 1.5px solid var(--tg-separator);
  border-radius: 999px;
  background: var(--tg-section);
  overflow: hidden;
}
:root.dark .stepper {
  border-color: color-mix(in srgb, var(--tg-text) 16%, transparent);
}
.step {
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  color: var(--tg-text);
  cursor: pointer;
  transition: background var(--duration-fast) ease;
}
.step:active:not(:disabled) {
  background: color-mix(in srgb, var(--tg-text) 9%, transparent);
}
.step:disabled {
  opacity: 0.3;
  pointer-events: none;
}
.value {
  min-width: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.large .step {
  width: 46px;
  height: 46px;
}
.large .value {
  min-width: 44px;
  font-size: 18px;
}
</style>

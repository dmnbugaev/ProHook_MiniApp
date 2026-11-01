<script setup lang="ts">
import { useTelegram } from "@/composables/useTelegram";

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
      −
    </button>
    <span class="value">{{ quantity }}</span>
    <button
      type="button"
      class="step"
      :disabled="quantity >= max"
      aria-label="Увеличить"
      @click="step(1, max, quantity)"
    >
      +
    </button>
  </div>
</template>

<style scoped>
.stepper {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}
.step {
  width: 34px;
  height: 34px;
  border: 1.5px solid var(--brand-ink);
  border-radius: var(--radius-control);
  background: var(--tg-section);
  color: var(--tg-text);
  font-size: 18px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
}
.step:disabled {
  opacity: 0.35;
  pointer-events: none;
}
.value {
  min-width: 24px;
  text-align: center;
  font-weight: 700;
}
.large .step {
  width: 44px;
  height: 44px;
  font-size: 22px;
}
</style>

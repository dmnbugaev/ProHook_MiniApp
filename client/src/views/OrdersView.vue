<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { api } from "@/api/client";
import type { ReservationView } from "@/lib/format";
import { RESERVATION_STATUS, formatDateTime, rub } from "@/lib/format";
import { useTelegram } from "@/composables/useTelegram";
import { track } from "@/lib/events";
import AppIcon from "@/components/AppIcon.vue";

/**
 * Мои заявки на резерв: статусы и отмена внутри приложения — раньше
 * статусы были только в чате с ботом (/orders). Эндпоинт
 * GET /api/reservations/mine уже существовал.
 */
const { mainButton, haptic, hapticNotify, confirm } = useTelegram();

const orders = ref<ReservationView[] | null>(null);
const error = ref<string | null>(null);
const cancelling = ref<string | null>(null);

onMounted(async () => {
  // MainButton здесь не нужен — прячем, если остался с прошлого экрана.
  mainButton?.hide();
  await reload();
});

onBeforeUnmount(() => {
  mainButton?.hide();
});

async function reload(): Promise<void> {
  error.value = null;
  try {
    const response = await api<{ items: ReservationView[] }>(
      "/api/reservations/mine",
    );
    orders.value = response.items;
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : "Не удалось загрузить заявки";
    orders.value = [];
  }
}

const canCancel = (status: ReservationView["status"]) =>
  status === "PENDING" || status === "READY";

function orderSum(order: ReservationView): number {
  return order.items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
}

async function cancel(order: ReservationView): Promise<void> {
  if (!canCancel(order.status) || cancelling.value) return;
  haptic("light");
  const yes = await confirm(`Отменить заявку ${order.publicId}?`);
  if (!yes) return;
  cancelling.value = order.publicId;
  error.value = null;
  try {
    const response = await api<{ ok: boolean; message: string }>(
      `/api/reservations/${order.publicId}/cancel`,
      { method: "POST", body: JSON.stringify({ publicId: order.publicId }) },
    );
    if (!response.ok) throw new Error(response.message);
    hapticNotify("success");
    track("reservation_cancelled", { public_id: order.publicId });
    await reload();
  } catch (caught) {
    hapticNotify("error");
    error.value = caught instanceof Error ? caught.message : "Не удалось отменить заявку";
  } finally {
    cancelling.value = null;
  }
}

const sorted = computed(() => orders.value ?? []);
</script>

<template>
  <div>
    <h1 class="title">Мои заявки</h1>

    <p v-if="error" class="hint-text error">{{ error }}</p>

    <div v-if="orders === null" class="loading">
      <span v-for="index in 3" :key="index" class="skeleton order-skeleton" />
    </div>

    <div v-else-if="sorted.length === 0" class="empty-state">
      <div class="icon"><AppIcon name="receipt" :size="30" /></div>
      <p>
        Заявок пока нет. Соберите корзину товаров — и мы отложим её к вашему
        визиту в магазин.
      </p>
      <RouterLink class="btn primary" to="/catalog">В каталог</RouterLink>
    </div>

    <div v-else class="orders">
      <article
        v-for="order in sorted"
        :key="order.publicId"
        class="order card"
        :data-status="order.status"
      >
        <header class="order-head">
          <span class="order-id">{{ order.publicId }}</span>
          <span class="status" :data-status="order.status">
            {{ RESERVATION_STATUS[order.status].label }}
          </span>
        </header>
        <p class="order-store">
          {{ order.storeName }}
          <template v-if="order.storeAddress"> · {{ order.storeAddress }}</template>
        </p>
        <ul class="order-items">
          <li v-for="item in order.items.slice(0, 3)" :key="item.productId">
            {{ item.name }} · {{ item.quantity }} шт.
          </li>
          <li v-if="order.items.length > 3" class="more">
            и ещё {{ order.items.length - 3 }} поз.
          </li>
        </ul>
        <p class="order-sum">
          {{ formatDateTime(order.createdAt) }} · ориентировочно
          {{ rub(orderSum(order)) }}
        </p>
        <button
          v-if="canCancel(order.status)"
          class="btn ghost small cancel"
          type="button"
          :disabled="cancelling === order.publicId"
          @click="cancel(order)"
        >
          {{ cancelling === order.publicId ? "Отменяю…" : "Отменить заявку" }}
        </button>
      </article>
    </div>

    <p class="hint-text note">
      Статусы приходят и в чат с ботом; готовую заявку выдаём на кассе после
      проверки возраста. 18+
    </p>
  </div>
</template>

<style scoped>
.title {
  font-size: 22px;
  font-weight: 900;
  letter-spacing: -0.01em;
  margin: var(--space-2) 0 var(--space-3);
}
.loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.order-skeleton {
  height: 120px;
}
.orders {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.order {
  padding: 14px 16px;
  border-left: 4px solid transparent;
}
.order[data-status="READY"] {
  border-left-color: #34c759;
}
.order[data-status="PENDING"] {
  border-left-color: #ff9500;
}
.order[data-status="COMPLETED"] {
  border-left-color: var(--tg-link);
}
.order[data-status="REJECTED"],
.order[data-status="CANCELLED"] {
  border-left-color: var(--tg-separator);
}
.order-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.order-id {
  font-weight: 800;
  font-size: 15px;
  letter-spacing: 0.02em;
}
/* Статус — пилюля с точкой, цвет по смыслу. */
.status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
  border-radius: 999px;
  padding: 3px 10px;
  color: #1e8e3e;
  background: color-mix(in srgb, #34c759 15%, transparent);
  white-space: nowrap;
}
.status::before {
  content: "";
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
}
.status[data-status="PENDING"] {
  color: #b25000;
  background: color-mix(in srgb, #ff9500 16%, transparent);
}
.status[data-status="REJECTED"],
.status[data-status="CANCELLED"] {
  color: var(--tg-hint);
  background: var(--tg-bg-secondary);
}
.status[data-status="COMPLETED"] {
  color: var(--tg-link);
  background: color-mix(in srgb, var(--tg-link) 12%, transparent);
}
:root.dark .status {
  color: #5ce27f;
}
:root.dark .status[data-status="PENDING"] {
  color: #ffb25e;
}
.order-store {
  margin: 8px 0 4px;
  font-size: 14px;
  color: var(--tg-hint);
}
.order-items {
  margin: 0;
  padding: 0 0 0 2px;
  list-style: none;
  font-size: 13px;
  color: var(--tg-text);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.order-items .more {
  color: var(--tg-hint);
}
.order-sum {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--tg-hint);
  font-variant-numeric: tabular-nums;
}
.cancel {
  margin-top: 10px;
}
.note {
  margin-top: var(--space-4);
}
.error {
  color: #c1271d;
}
:root.dark .error {
  color: #ff7a70;
}
</style>

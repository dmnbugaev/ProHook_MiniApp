<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useCatalog } from "@/composables/useCatalog";
import { useTelegram } from "@/composables/useTelegram";
import { storeLines } from "@/lib/format";
import AppIcon from "@/components/AppIcon.vue";

const open = defineModel<boolean>("open", { default: false });

const catalog = useCatalog();
const { hapticSelect } = useTelegram();

const cityId = ref<string>(catalog.selectedCity.value?.id ?? "saratov");
watch(open, (value) => {
  if (value) cityId.value = catalog.selectedCity.value?.id ?? "saratov";
});

/** Заголовок и адрес точки без повтора: имя часто дублирует адрес. */
const cityStores = computed(() =>
  catalog.stores.value
    .filter((store) => store.cityId === cityId.value)
    .map((store) => ({ store, lines: storeLines(store) })),
);

function pick(storeId: string): void {
  hapticSelect();
  catalog.setStore(storeId);
  open.value = false;
}

function clearStore(): void {
  hapticSelect();
  catalog.setStore(null);
  open.value = false;
}
</script>

<template>
  <Teleport to="body">
    <!-- Без Transition: в троттляемых webview leave-анимация может
         зависнуть и оставить невидимый оверлей поверх интерфейса. -->
    <div v-if="open" class="overlay" @click.self="open = false">
        <div class="sheet">
          <div class="handle" />
          <h3>Магазин</h3>
          <p class="hint-text">
            Цена и наличие зависят от выбранной точки.
          </p>
          <div class="chip-row cities">
            <button
              v-for="city in catalog.cities.value"
              :key="city.id"
              type="button"
              class="chip"
              :class="{ active: cityId === city.id }"
              @click="cityId = city.id"
            >
              {{ city.name }}
            </button>
          </div>
          <div class="stores">
            <button
              v-for="{ store, lines } in cityStores"
              :key="store.id"
              type="button"
              class="store"
              :class="{ active: catalog.storeId.value === store.id }"
              @click="pick(store.id)"
            >
              <span class="store-text">
                <span class="store-name">{{ lines.title }}</span>
                <span v-if="lines.address" class="store-address">{{
                  lines.address
                }}</span>
                <span v-if="store.hours" class="store-hours">{{
                  store.hours
                }}</span>
              </span>
              <span class="check">
                <AppIcon name="check" :size="14" :stroke-width="3" />
              </span>
            </button>
          </div>
          <button
            v-if="catalog.storeId.value"
            class="btn quiet block"
            type="button"
            @click="clearStore"
          >
            Показывать цены всех магазинов
          </button>
        </div>
      </div>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgb(0 0 0 / 45%);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: flex-end;
}
.sheet {
  width: 100%;
  max-height: 78dvh;
  overflow-y: auto;
  background: var(--tg-bg);
  border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
  padding: var(--space-2) var(--space-4) calc(var(--space-4) + env(safe-area-inset-bottom));
  box-shadow: var(--shadow-float);
  max-width: 640px;
  margin: 0 auto;
}
.handle {
  width: 40px;
  height: 4px;
  border-radius: 999px;
  background: var(--tg-separator);
  margin: var(--space-2) auto var(--space-3);
}
h3 {
  margin: 0 0 4px;
  font-size: 18px;
  font-weight: 800;
}
.cities {
  margin: var(--space-2) 0;
}
.stores {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: var(--space-2) 0 var(--space-3);
}
.store {
  position: relative;
  text-align: left;
  background: var(--tg-section);
  border: 1.5px solid var(--tg-separator);
  border-radius: var(--radius-card);
  padding: 12px 46px 12px 14px;
  cursor: pointer;
  color: var(--tg-text);
  display: flex;
  align-items: center;
  box-shadow: var(--shadow-card);
  transition: border-color var(--duration-fast) ease;
}
.store:active {
  border-color: color-mix(in srgb, var(--tg-text) 30%, var(--tg-separator));
}
.store.active {
  border-color: rgba(0, 0, 0, 0.85);
  box-shadow: var(--shadow-hard-sm);
}
/* Тёмная тема: рамка из текстового цвета, выбранному магазину — жёлтая. */
:root.dark .store {
  border-color: color-mix(in srgb, var(--tg-text) 14%, transparent);
}
:root.dark .store.active {
  border-color: var(--brand-accent);
  box-shadow: none;
}
.store-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.store-name {
  display: block;
  font-weight: 700;
}
.store-address {
  display: block;
  font-size: 13px;
  color: var(--tg-hint);
  margin-top: 2px;
}
.store-hours {
  display: block;
  font-size: 12px;
  color: var(--tg-hint);
  margin-top: 2px;
}
/* Жёлтая плашка-галочка у выбранного магазина. */
.check {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  width: 26px;
  height: 26px;
  display: none;
  align-items: center;
  justify-content: center;
  background: var(--brand-accent);
  border: 1.5px solid rgba(0, 0, 0, 0.85);
  border-radius: 8px;
  color: #000;
}
.store.active .check {
  display: inline-flex;
}
</style>

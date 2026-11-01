<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useCatalog } from "@/composables/useCatalog";
import { useTelegram } from "@/composables/useTelegram";

const open = defineModel<boolean>("open", { default: false });

const catalog = useCatalog();
const { hapticSelect } = useTelegram();

const cityId = ref<string>(catalog.selectedCity.value?.id ?? "saratov");
watch(open, (value) => {
  if (value) cityId.value = catalog.selectedCity.value?.id ?? "saratov";
});

const cityStores = computed(() =>
  catalog.stores.value.filter((store) => store.cityId === cityId.value),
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
              v-for="store in cityStores"
              :key="store.id"
              type="button"
              class="store"
              :class="{ active: catalog.storeId.value === store.id }"
              @click="pick(store.id)"
            >
              <span class="store-name">{{ store.name }}</span>
              <span v-if="store.address" class="store-address">{{
                store.address
              }}</span>
              <span v-if="store.hours" class="store-hours">{{
                store.hours
              }}</span>
              <span v-if="catalog.storeId.value === store.id" class="check">✓</span>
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
  background: rgb(0 0 0 / 40%);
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
  padding: 12px 40px 12px 14px;
  cursor: pointer;
  color: var(--tg-text);
}
.store.active {
  border-color: var(--brand-ink);
  box-shadow: inset 0 0 0 1.5px var(--brand-ink);
}
.store-name {
  display: block;
  font-weight: 600;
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
.check {
  position: absolute;
  right: 14px;
  top: 50%;
  transform: translateY(-50%);
  font-weight: 800;
}
</style>

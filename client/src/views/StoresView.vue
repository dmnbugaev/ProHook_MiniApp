<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useCatalog } from "@/composables/useCatalog";
import { useTelegram } from "@/composables/useTelegram";
import { storeLines } from "@/lib/format";
import AppIcon from "@/components/AppIcon.vue";

const catalog = useCatalog();
const { hapticSelect, openLink } = useTelegram();
const activeCity = ref<string>("saratov");

onMounted(async () => {
  await catalog.loadMeta();
  if (catalog.selectedCity.value) {
    activeCity.value = catalog.selectedCity.value.id;
  }
});

const cityName = computed(
  () =>
    catalog.cities.value.find((city) => city.id === activeCity.value)?.name ?? "",
);

/** Заголовок и адрес точки без повтора: имя часто дублирует адрес. */
const cityStores = computed(() =>
  catalog.stores.value
    .filter((store) => store.cityId === activeCity.value)
    .map((store) => ({ store, lines: storeLines(store) })),
);

const contacts = computed(() => catalog.meta.value?.content.contacts);
const seller = computed(() => catalog.meta.value?.content.seller);

function pick(storeId: string): void {
  hapticSelect();
  catalog.setStore(storeId);
}

function openMap(storeName: string, address?: string): void {
  const query = `ПроХук ${cityName.value} ${address ?? storeName}`;
  openLink(`https://yandex.ru/maps/?text=${encodeURIComponent(query)}`);
}
</script>

<template>
  <div>
    <h1 class="title">Магазины</h1>

    <div class="chip-row">
      <button
        v-for="city in catalog.cities.value"
        :key="city.id"
        type="button"
        class="chip"
        :class="{ active: activeCity === city.id }"
        @click="activeCity = city.id"
      >
        {{ city.name }}
      </button>
    </div>

    <div class="stores">
      <div
        v-for="{ store, lines } in cityStores"
        :key="store.id"
        class="store card"
        :class="{ current: catalog.storeId.value === store.id }"
      >
        <div class="store-main">
          <span class="store-name">{{ lines.title }}</span>
          <span v-if="lines.address" class="store-address">
            {{ cityName }}, {{ lines.address }}
          </span>
          <span v-if="store.hours" class="store-hours">
            <AppIcon name="clock" :size="13" :stroke-width="2" />
            {{ store.hours }}
          </span>
        </div>
        <div class="store-actions">
          <button
            class="btn small"
            :class="{
              primary: catalog.storeId.value !== store.id,
              quiet: catalog.storeId.value === store.id,
            }"
            type="button"
            @click="pick(store.id)"
          >
            {{
              catalog.storeId.value === store.id ? "Выбран" : "Выбрать"
            }}
          </button>
          <button
            class="btn ghost small"
            type="button"
            @click="openMap(store.name, store.address)"
          >
            <AppIcon name="pin" :size="14" :stroke-width="2" />
            На карте
          </button>
        </div>
      </div>
    </div>

    <div v-if="contacts" class="section-title">
      <h2>Сеть ПроХук</h2>
    </div>
    <div v-if="contacts" class="contacts card">
      <a class="contact-row" :href="contacts.phoneHref">
        <AppIcon name="phone" :size="16" :stroke-width="1.8" />
        {{ contacts.phone }}
      </a>
      <a class="contact-row" :href="`mailto:${contacts.email}`">
        <AppIcon name="mail" :size="16" :stroke-width="1.8" />
        {{ contacts.email }}
      </a>
      <button class="link-btn" type="button" @click="openLink(contacts.vk)">
        <AppIcon name="external" :size="15" :stroke-width="1.8" />
        Сообщество ВКонтакте
      </button>
      <button class="link-btn" type="button" @click="openLink(contacts.telegram)">
        <AppIcon name="external" :size="15" :stroke-width="1.8" />
        Канал в Telegram
      </button>
      <span class="hint-text contacts-hours">{{ contacts.hours }}</span>
    </div>

    <div v-if="seller" class="section-title">
      <h2>О продавце</h2>
    </div>
    <div v-if="seller" class="card legal">
      <p>{{ seller.legalName }}</p>
      <p>ИНН {{ seller.inn }} · ОГРНИП {{ seller.ogrnip }}</p>
      <p class="hint-text">
        Продажа табачной и никотинсодержащей продукции лицам младше 18 лет
        запрещена. Заявка на резерв не является онлайн-покупкой: оплата —
        только в магазине. 18+
      </p>
    </div>
  </div>
</template>

<style scoped>
.title {
  font-size: 22px;
  font-weight: 900;
  letter-spacing: -0.01em;
  margin: var(--space-2) 0 var(--space-2);
}
.stores {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.store {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: 14px;
  border-left: 4px solid transparent;
}
/* Выбранный магазин — жёлтая дорожка слева. */
.store.current {
  border-left-color: var(--brand-accent);
}
.store-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.store-name {
  font-weight: 700;
}
.store-address {
  font-size: 13px;
  color: var(--tg-hint);
}
.store-hours {
  font-size: 12px;
  color: var(--tg-hint);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 2px;
}
.store-actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex-shrink: 0;
}
.contacts {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font-size: 15px;
}
.contact-row {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-weight: 600;
}
.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  background: none;
  border: none;
  padding: 0;
  color: var(--tg-link);
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.contacts-hours {
  border-top: 1px solid var(--tg-separator);
  padding-top: var(--space-2);
  margin-top: var(--space-1);
}
.legal {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  line-height: 1.55;
}
.legal p {
  margin: 0;
}
</style>

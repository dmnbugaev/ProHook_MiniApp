<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useCatalog } from "@/composables/useCatalog";
import { useTelegram } from "@/composables/useTelegram";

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

const cityStores = computed(() =>
  catalog.stores.value.filter((store) => store.cityId === activeCity.value),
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
      <div v-for="store in cityStores" :key="store.id" class="store card">
        <div class="store-main">
          <span class="store-name">{{ store.name }}</span>
          <span v-if="store.address" class="store-address">
            {{ cityName }}{{ store.address ? `, ${store.address}` : "" }}
          </span>
          <span v-if="store.hours" class="store-hours">🕒 {{ store.hours }}</span>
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
              catalog.storeId.value === store.id ? "Выбран ✓" : "Выбрать"
            }}
          </button>
          <button
            class="btn ghost small"
            type="button"
            @click="openMap(store.name, store.address)"
          >
            На карте
          </button>
        </div>
      </div>
    </div>

    <div v-if="contacts" class="section-title">
      <h2>Сеть ПроХук</h2>
    </div>
    <div v-if="contacts" class="contacts card">
      <a :href="contacts.phoneHref">{{ contacts.phone }}</a>
      <a :href="`mailto:${contacts.email}`">{{ contacts.email }}</a>
      <button class="link-btn" type="button" @click="openLink(contacts.vk)">
        Сообщество ВКонтакте
      </button>
      <button class="link-btn" type="button" @click="openLink(contacts.telegram)">
        Канал в Telegram
      </button>
      <span class="hint-text">{{ contacts.hours }}</span>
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
.link-btn {
  background: none;
  border: none;
  padding: 0;
  color: var(--tg-link);
  font-size: 15px;
  text-align: left;
  cursor: pointer;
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

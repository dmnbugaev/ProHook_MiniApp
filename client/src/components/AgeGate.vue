<script setup lang="ts">
import { ref } from "vue";
import { useAge } from "@/composables/useAge";

const { confirm } = useAge();
const declined = ref(false);
</script>

<template>
  <div class="gate">
    <div class="panel">
      <div class="logo">ПРО<span>ХУК</span></div>
      <h1>Сеть магазинов ПроХук</h1>
      <p class="lead">
        Материалы предназначены для совершеннолетних. Ассортимент сети
        включает табачную и никотинсодержащую продукцию (18+).
      </p>
      <template v-if="!declined">
        <p class="question">Вам есть 18 лет?</p>
        <div class="actions">
          <button class="btn primary block" type="button" @click="confirm()">
            Да, мне 18+
          </button>
          <button class="btn ghost block" type="button" @click="declined = true">
            Нет
          </button>
        </div>
      </template>
      <div v-else class="declined">
        <p>
          Спасибо за честность. Доступ к каталогу возможен только
          совершеннолетним — приходите, когда исполнится 18.
        </p>
        <button class="btn quiet block" type="button" @click="declined = false">
          Вернуться
        </button>
      </div>
      <p class="footnote">
        Продажа — только в магазинах после проверки возраста. Онлайн-оплаты и
        доставки нет.
      </p>
    </div>
  </div>
</template>

<style scoped>
.gate {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: var(--tg-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-6);
}
.panel {
  max-width: 420px;
  width: 100%;
  text-align: center;
}
.logo {
  font-size: 34px;
  font-weight: 900;
  letter-spacing: 0.02em;
  margin-bottom: var(--space-4);
}
.logo span {
  background: var(--brand-accent);
  color: #000;
  padding: 0 6px;
  border-radius: 6px;
  margin-left: 3px;
}
h1 {
  font-size: 22px;
  margin: 0 0 var(--space-3);
}
.lead {
  color: var(--tg-hint);
  font-size: 14px;
  line-height: 1.55;
}
.question {
  font-size: 20px;
  font-weight: 700;
  margin: var(--space-6) 0 var(--space-3);
}
.actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.declined p {
  font-size: 15px;
  line-height: 1.55;
  margin: var(--space-6) 0 var(--space-3);
}
.footnote {
  margin-top: var(--space-6);
  font-size: 12px;
  color: var(--tg-hint);
}
</style>

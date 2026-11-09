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
      <div class="age-badge">18+</div>
      <h1>Сеть магазинов ПроХук</h1>
      <p class="lead">
        Материалы предназначены для совершеннолетних. Ассортимент сети
        включает табачную и никотинсодержащую продукцию.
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
  max-width: 400px;
  width: 100%;
  text-align: center;
  background: var(--tg-section);
  border: 2px solid var(--brand-ink);
  border-radius: var(--radius-sheet);
  box-shadow: 6px 6px 0 0 rgba(0, 0, 0, 0.85);
  padding: var(--space-6) var(--space-5);
}
.logo {
  font-size: 32px;
  font-weight: 900;
  letter-spacing: 0.02em;
  line-height: 1;
  margin-bottom: var(--space-3);
}
.logo span {
  display: inline-block;
  background: var(--brand-accent);
  color: #000;
  padding: 2px 6px;
  border-radius: 7px;
  margin-left: 3px;
  box-shadow: 2px 2px 0 0 rgba(0, 0, 0, 0.85);
}
.age-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  margin-bottom: var(--space-3);
  border: 2px solid var(--brand-ink);
  border-radius: 999px;
  background: var(--brand-accent);
  color: #000;
  font-size: 17px;
  font-weight: 900;
  box-shadow: 2px 2px 0 0 rgba(0, 0, 0, 0.85);
}
h1 {
  font-size: 21px;
  margin: 0 0 var(--space-3);
  letter-spacing: -0.01em;
}
.lead {
  color: var(--tg-hint);
  font-size: 14px;
  line-height: 1.55;
}
.question {
  font-size: 19px;
  font-weight: 800;
  margin: var(--space-5) 0 var(--space-3);
}
.actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.declined p {
  font-size: 15px;
  line-height: 1.55;
  margin: var(--space-5) 0 var(--space-3);
  color: var(--tg-hint);
}
.footnote {
  margin-top: var(--space-5);
  font-size: 12px;
  color: var(--tg-hint);
  line-height: 1.5;
}
</style>

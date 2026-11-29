import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router";
import { initTelegram } from "./composables/useTelegram";
import { initCounter } from "./lib/metrika";
import "./assets/main.css";

// Сначала Telegram SDK (с таймаутом), затем монтирование приложения:
// компоненты читают состояние Telegram синхронно при создании.
await initTelegram();

createApp(App).use(router).mount("#app");

// Счётчик Метрики — только после router.isReady(): до первого перехода
// роутера в location.href лежит хеш tgWebAppData с данными Telegram,
// которые Метрике передавать нельзя. Согласие проверяется внутри
// (lib/metrika.ts); согласие выдаётся в середине сеанса — watch в
// ConsentGate подключит счётчик после первого роутинга.
void router.isReady().then(() => initCounter(router));

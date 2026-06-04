import { createApp } from "vue";
import { createPinia } from "pinia";
import PrimeVue from "primevue/config";
import ToastService from "primevue/toastservice";
import Aura from "@primeuix/themes/aura";
import router from "./router";
import "./assets/style.css";
import "primeicons/primeicons.css";
import App from "./App.vue";
import { Chart as ChartJS } from "chart.js";
import ChartDataLabels from "chartjs-plugin-datalabels";
import ConfirmationService from "primevue/confirmationservice";

ChartJS.register(ChartDataLabels);

const app = createApp(App);
app.use(PrimeVue, {
  theme: {
    preset: Aura,
  },
});
app.use(createPinia());
app.use(ConfirmationService);
app.use(ToastService);
app.use(router);

app.mount("#app");

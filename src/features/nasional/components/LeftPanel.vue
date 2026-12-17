<script setup>
import { watch, onMounted, onBeforeUnmount } from "vue";
import Chart from "primevue/chart";
import { useRenderTracker } from "../utils/chartRenderTracker";

const props = defineProps({
  isPageBusy: Boolean,

  showPrimaryAggregationFilter: Boolean,
  showPrimaryMethodFilter: Boolean,
  showDynamicChartTypeFilter: Boolean,
  showStackBarFilter: Boolean,
  showCombineBarModeFilter: Boolean,
  showPrimaryDisplayUnitFilter: Boolean,

  primaryMeasure: {
    type: String,
    default: "",
  },
  primaryAggregation: {
    type: String,
    default: "",
  },
  primaryMethod: {
    type: String,
    default: "",
  },
  primaryDisplayUnit: {
    type: String,
    default: "",
  },

  primaryDisplayUnitOptions: {
    type: Array,
    default: () => [],
  },

  dynamicChartType: {
    type: String,
    default: "line",
  },
  combineBarMode: {
    type: String,
    default: "standard",
  },

  isPrimaryMonthlyDisabled: Boolean,
  isPrimaryQuarterlyDisabled: Boolean,
  isPrimaryYearlyDisabled: Boolean,

  filterOptions: {
    type: Object,
    required: true,
  },

  leftChartKey: {
    type: String,
    required: true,
  },
  chartDataL: {
    type: Object,
    required: true,
  },
  chartOptionsL: {
    type: Object,
    required: true,
  },
  valueLabelPlugin: {
    type: Object,
    required: true,
  },
});

const renderTracker = useRenderTracker();

const emit = defineEmits([
  "primary-measure-change",
  "primary-aggregation-change",
  "primary-method-change",
  "update:primary-display-unit",
  "update:dynamic-chart-type",
  "update:combine-bar-mode",
]);

const onDynamicChartTypeChange = (event) => {
  emit("update:dynamic-chart-type", event.target.value);
};

const onCombineBarModeChange = (event) => {
  emit("update:combine-bar-mode", event.target.value);
};

const onPrimaryDisplayUnitChange = (event) => {
  emit("update:primary-display-unit", event.target.value);
};

// const leftRenderPlugin = {
//   id: "left-render-tracker",

//   afterRender(chart) {
//     renderTracker.markRendered("leftChart");

//     console.log("[Left Chart Rendered]", chart.id);
//   },
// };

const leftRenderPlugin = {
  id: "left-render-tracker",

  // afterInit(chart) {
  //   console.log("INIT left panel", chart.id);
  // },

  // afterDestroy(chart) {
  //   console.log("DESTROY left panel", chart.id);
  // },

  afterRender(chart) {
    renderTracker.markRendered("leftChart");

    // console.log("RENDER left panel", chart.id);
  },
};

// console.log("___________________");
// console.log("Ini Props leftPanel");
// console.log("___________________");
// console.log(
//   props.isPageBusy,
//   props.showPrimaryAggregationFilter,
//   props.showPrimaryMethodFilter,
//   props.showDynamicChartTypeFilter,
//   props.showStackBarFilter,
//   props.showCombineBarModeFilter,
//   props.showPrimaryDisplayUnitFilter,
//   props.primaryMeasure,
//   props.primaryAggregation,
//   props.primaryMethod,
//   props.primaryDisplayUnit,
//   props.primaryDisplayUnitOptions,
//   props.dynamicChartType,
//   props.combineBarMode,
//   props.isPrimaryMonthlyDisabled,
//   props.isPrimaryQuarterlyDisabled,
//   props.isPrimaryYearlyDisabled,
//   props.filterOptions,
//   props.leftChartKey,
//   props.chartDataL,
//   props.chartOptionsL,
//   props.valueLabelPlugin,
// );
// console.log("___________________");

// onMounted(() => {
//   console.log("LEFT PANEL MOUNT");
// });

// onBeforeUnmount(() => {
//   console.log("LEFT PANEL UNMOUNT");
// });

// watch(
//   () => [props.chartDataL, props.chartOptionsL],
//   () => {
//     console.log("LEFT PROPS CHANGED");
//   },
//   { deep: false },
// );

// watch(
//   () => props.chartDataL,
//   () => {
//     console.log("DATA CHANGED");
//   },
//   { deep: false },
// );

// watch(
//   () => props.chartOptionsL,
//   () => {
//     console.log("OPTIONS CHANGED");
//   },
//   { deep: false },
// );

// watch(
//   () => props.chartDataL.datasets.length,
//   (v) => {
//     console.log("DATASET LENGTH =", v);
//   },
//   { immediate: true },
// );

// watch(
//   () => props.leftChartKey,
//   (n, o) => {
//     console.log("LEFT KEY");
//     console.log("OLD =", o);
//     console.log("NEW =", n);
//   },
//   {
//     immediate: true,
//   },
// );

// import { onUpdated } from "vue";

// onUpdated(() => {
//   console.log("LEFT PANEL UPDATED");
// });
</script>

<template>
  <div>
    <div class="theme-filter-panel mb-3 rounded-lg border p-3">
      <div class="grid grid-cols-1 gap-3 md:grid-cols-4">
        <div>
          <label class="theme-text-muted mb-1 block text-[12px]"
            >Pilih Tampilan</label
          >
          <select
            class="theme-select w-full rounded-md px-2 py-2 text-[13px]"
            :value="primaryMeasure ?? ''"
            @change="emit('primary-measure-change', $event)"
            :disabled="isPageBusy"
          >
            <option value="" disabled>Pilih tampilan</option>
            <option
              v-for="opt in filterOptions.measure"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </div>

        <div v-if="showPrimaryAggregationFilter">
          <label class="theme-text-muted mb-1 block text-[12px]"
            >Pilih Periode</label
          >
          <select
            class="theme-select w-full rounded-md px-2 py-2 text-[13px]"
            :value="primaryAggregation ?? ''"
            @change="emit('primary-aggregation-change', $event)"
            :disabled="isPageBusy"
          >
            <option value="" disabled>Pilih periode</option>
            <option value="monthly" :disabled="isPrimaryMonthlyDisabled">
              Bulanan
            </option>
            <option value="quarterly" :disabled="isPrimaryQuarterlyDisabled">
              Triwulanan
            </option>
            <option value="yearly" :disabled="isPrimaryYearlyDisabled">
              Tahunan
            </option>
          </select>
        </div>

        <div v-if="showPrimaryMethodFilter && primaryAggregation === 'monthly'">
          <label class="theme-text-muted mb-1 block text-[12px]"
            >Metode Bulanan</label
          >
          <select
            class="theme-select w-full rounded-md px-2 py-2 text-[13px]"
            :value="primaryMethod ?? ''"
            @change="emit('primary-method-change', $event)"
            :disabled="isPageBusy"
          >
            <option value="" disabled>Pilih metode</option>
            <option
              v-for="opt in filterOptions.monthlyMethods"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </div>

        <div
          v-if="showPrimaryMethodFilter && primaryAggregation === 'quarterly'"
        >
          <label class="theme-text-muted mb-1 block text-[12px]"
            >Metode Triwulanan</label
          >
          <select
            class="theme-select w-full rounded-md px-2 py-2 text-[13px]"
            :value="primaryMethod ?? ''"
            @change="emit('primary-method-change', $event)"
            :disabled="isPageBusy"
          >
            <option value="" disabled>Pilih metode</option>
            <option
              v-for="opt in filterOptions.quarterlyMethods"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </div>

        <div v-if="showPrimaryDisplayUnitFilter">
          <label class="theme-text-muted mb-1 block text-[12px]"
            >Satuan Rupiah</label
          >
          <select
            class="theme-select w-full rounded-md px-2 py-2 text-[13px]"
            :value="primaryDisplayUnit ?? ''"
            @change="onPrimaryDisplayUnitChange"
            :disabled="isPageBusy"
          >
            <option value="" disabled>Pilih satuan</option>
            <option
              v-for="opt in primaryDisplayUnitOptions"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </div>

        <div v-show="showDynamicChartTypeFilter">
          <label class="theme-text-muted mb-1 block text-[12px]"
            >Tipe Chart Dinamis</label
          >
          <select
            class="theme-select w-full rounded-md px-2 py-2 text-[13px]"
            :value="dynamicChartType"
            @change="onDynamicChartTypeChange"
            :disabled="isPageBusy"
          >
            <option
              v-for="opt in filterOptions.chartTypes"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </div>

        <div v-show="showStackBarFilter && showCombineBarModeFilter">
          <label class="theme-text-muted mb-1 block text-[12px]"
            >Mode Bar Gabungan</label
          >
          <select
            class="theme-select w-full rounded-md px-2 py-2 text-[13px]"
            :value="combineBarMode"
            @change="onCombineBarModeChange"
            :disabled="isPageBusy"
          >
            <option
              v-for="opt in filterOptions.combineBarModes"
              :key="opt.value"
              :value="opt.value"
            >
              {{ opt.label }}
            </option>
          </select>
        </div>
      </div>
    </div>

    <Chart
      v-if="chartDataL.datasets.length > 0"
      :key="leftChartKey"
      :type="dynamicChartType"
      :data="chartDataL"
      :options="chartOptionsL"
      :plugins="[valueLabelPlugin, leftRenderPlugin]"
      class="chart-left-dynamic h-120"
    />
  </div>
</template>

<style scoped>
.theme-text-muted {
  color: var(--p-text-muted-color);
}

.theme-filter-panel {
  border-color: var(--p-content-border-color);
  background: var(--p-content-background);
}

.theme-select {
  color: var(--p-text-color);
  background: var(--p-content-background);
  border: 1px solid var(--p-content-border-color);
  outline: none;
}

.theme-select:focus {
  border-color: var(--p-primary-500);
  box-shadow: 0 0 0 1px var(--p-primary-500);
}
</style>

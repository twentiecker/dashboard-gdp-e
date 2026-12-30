import { computed, nextTick, ref, watch } from "vue";
import { fetchDashboard, fetchSeries, toChartDataset } from "../services/nasionalAPI";
import { useRenderTracker } from "../utils/chartRenderTracker";
import { normalizeTextKey } from "../utils/chartHelpers";
import { buildPdbComponentMappings, isAllowedByComponentRule } from "../utils/pdbHelpers";

export function useDataLoader({ chartStore, staticComponent, staticMeasure, componentRuleMode, selectedProvince }) {
  const renderTracker = useRenderTracker();
  const provinceOptions = ref([]);
  const pdbIndicatorOptions = ref([]);
  const cards = ref([]);
  const indicatorSearch = ref("");
  const searchTerms = computed(() => normalizeTextKey(indicatorSearch.value).split(" ").filter(Boolean));
  const filteredCards = computed(() => {
    if (!searchTerms.value.length) return cards.value;
    return cards.value.filter((card) => {
      const text = normalizeTextKey([card.indicatorName, card.kode, card.groupCode].join(" "));
      return searchTerms.value.every((term) => text.includes(term));
    });
  });
  const activeStaticDataset = ref(null);
  const dynamicIndicatorUnitMap = ref({});
  const isLoadingCards = ref(false);
  const loadError = ref("");
  let dashboardRequest = 0;
  let staticRequest = 0;

  const filteredPdbIndicatorOptions = computed(() =>
    pdbIndicatorOptions.value.filter((item) => isAllowedByComponentRule(item, componentRuleMode.value)),
  );
  const activeStaticIndicator = computed(() =>
    filteredPdbIndicatorOptions.value.find((item) => String(item.kode) === String(staticComponent.value)),
  );
  const activeMappedSource = computed(() => activeStaticIndicator.value?.mappedSource ?? "");
  const globalComponentOptions = computed(() =>
    filteredPdbIndicatorOptions.value.map((item) => ({
      label: item.shortLabel || item.deskripsi,
      fullLabel: item.isHeader ? item.fullLabel : "",
      value: String(item.kode),
      isHeader: item.isHeader,
    })),
  );

  function resetAllDataState() {
    dashboardRequest++;
    staticRequest++;
    isLoadingCards.value = false;
    activeStaticDataset.value = null;
    cards.value = [];
    chartStore.selectedDataset = [];
    renderTracker.reset();
  }

  async function reloadBySelectedComponent() {
    const request = ++dashboardRequest;
    staticRequest++;
    const wilayah = selectedProvince.value;
    const fallback = { staticPeriod: "quarterly", staticMethod: "qtoq" };
    isLoadingCards.value = true;
    loadError.value = "";
    staticMeasure.value = "nilai";

    try {
      let data = await fetchDashboard(wilayah, staticComponent.value);
      if (request !== dashboardRequest) return null;
      provinceOptions.value = [
        { label: "NASIONAL", value: "00" },
        ...data.provinces.map((item) => ({ label: item.nama_wilayah, value: item.kode_wilayah })),
      ];
      pdbIndicatorOptions.value = buildPdbComponentMappings(data.components);
      const selected = activeStaticIndicator.value ?? filteredPdbIndicatorOptions.value[0];
      if (!selected) {
        resetAllDataState();
        return fallback;
      }
      if (String(selected.kode) !== String(data.context.komponen)) {
        data = await fetchDashboard(wilayah, selected.kode);
        if (request !== dashboardRequest) return null;
      }

      const datasets = data.cards.map(toChartDataset);
      const staticDataset = toChartDataset(data.pdbChart);
      chartStore.clearAllCompareConfigs();
      renderTracker.reset();
      cards.value = datasets;
      renderTracker.expect("cards", filteredCards.value.length);
      renderTracker.expect("leftChart", datasets.length ? 1 : 0);
      renderTracker.expect("rightChart", staticDataset ? 1 : 0);
      staticComponent.value = String(selected.kode);
      dynamicIndicatorUnitMap.value = Object.fromEntries(datasets.flatMap((dataset) => [
        [dataset.kode, dataset.satuan],
        [`name:${normalizeTextKey(dataset.deskripsi)}`, dataset.satuan],
      ]));
      activeStaticDataset.value = staticDataset;

      if (datasets.length) chartStore.initPrimary(datasets[0]);
      else chartStore.selectedDataset = [];

      await nextTick();
      return staticDataset && !staticDataset.series.quarterly.length
        ? { staticPeriod: "yearly", staticMethod: "annual" }
        : fallback;
    } catch (error) {
      if (request !== dashboardRequest) return null;
      console.error("Gagal memuat dasbor Nasional", error);
      resetAllDataState();
      loadError.value = "Data Nasional gagal dimuat. Coba pilih kembali wilayah atau komponen.";
      return fallback;
    } finally {
      if (request === dashboardRequest) isLoadingCards.value = false;
    }
  }

  async function loadActiveStaticDataset() {
    if (!activeStaticIndicator.value || isLoadingCards.value) return;
    const request = ++staticRequest;
    try {
      const { datasets } = await fetchSeries(selectedProvince.value, "pdb", [staticComponent.value], staticMeasure.value);
      if (request === staticRequest) activeStaticDataset.value = toChartDataset(datasets[0]);
    } catch (error) {
      if (request !== staticRequest) return;
      console.error("Gagal memuat seri PDB", error);
      activeStaticDataset.value = null;
      loadError.value = "Seri PDB gagal dimuat.";
    }
  }

  watch(
    () => chartStore.selectedDataset.map((dataset) => dataset.preview ? dataset.kode : "").filter(Boolean).join("|"),
    async () => {
      const selected = chartStore.selectedDataset.filter((dataset) => dataset.preview);
      if (!selected.length) return;
      const request = dashboardRequest;
      try {
        const { datasets } = await fetchSeries(selectedProvince.value, selected[0].source, selected.map((dataset) => dataset.kode));
        if (request !== dashboardRequest) return;
        const detailed = new Map(datasets.map((entry) => [String(entry.kode), toChartDataset(entry)]));
        for (const dataset of [...cards.value, ...chartStore.selectedDataset]) {
          if (detailed.has(dataset.kode)) Object.assign(dataset, detailed.get(dataset.kode));
        }
      } catch (error) {
        if (request !== dashboardRequest) return;
        console.error("Gagal memuat detail seri Nasional", error);
        loadError.value = "Riwayat indikator gagal dimuat. Kartu masih menampilkan ringkasan.";
      }
    },
  );

  return {
    activeMappedSource, activeStaticDataset, cards, dynamicIndicatorUnitMap,
    filteredCards, indicatorSearch, filteredPdbIndicatorOptions, globalComponentOptions, isLoadingCards, loadError,
    provinceOptions, loadActiveStaticDataset, reloadBySelectedComponent, resetAllDataState,
  };
}

import { ref, computed, nextTick } from "vue";
import {
  // -------------------------------------
  // pkrt
  // -------------------------------------
  fetchRegionalPkrtIndicators,
  getRegionalPkrtIndicator,
  buildRegionalDataForIndicator,
  fetchNationalPkrtIndicators,
  buildNationalPkrtEntry,
  // -------------------------------------

  // -------------------------------------
  // pkp dan pmtb
  // -------------------------------------
  getRegionalAggregatedIndicator,
  buildRegionalDataForAggregatedIndicator,
  fetchRegionalAggregatedIndicatorOptions,
  loadRegionalAggregatedDataBatch,
  // -------------------------------------

  // -------------------------------------
  // generic
  // -------------------------------------
  fetchIndicatorsBySource,
  buildDynamicDatasetFromApi,
  buildPdbStaticDatasetFromComponent,
  // -------------------------------------
} from "../services/pkrtAPI";
import { mapWithConcurrency } from "../utils/asyncHelpers";
import { normalizeTextKey } from "../utils/chartHelpers";
import {
  buildPdbComponentMappings,
  hasRegionalAggregatedIndicators,
  isAllowedByComponentRule,
} from "../utils/pdbHelpers";
import { fetchRegionalPdbComponents, isLivePdbSource } from "../services/pdbAPI";

export function useDataLoader({
  chartStore,
  staticComponent,
  staticMeasure,
  componentRuleMode,
  selectedProvince,
  getRegionalProvinceMap,
  getPdbCatalogRegion,
}) {
  // =========================================================
  // Debug Variabel
  // =========================================================
  let cardsRequestId = 0;
  // =========================================================

  const getProvinceKey = () =>
    String(selectedProvince?.value ?? "indonesia").toLowerCase();
  const pdbIndicatorOptions = ref([]);
  const activeSource = ref("");
  const activeStaticDatasetRef = ref(null);
  const dynamicIndicatorUnitMap = ref({});
  const cards = ref([]);
  const isLoadingCards = ref(false);
  const regionalIndicatorLoadFailed = ref(false);

  const dynamicDatasetCache = new Map();
  const staticDatasetCache = new Map();

  const filteredPdbIndicatorOptions = computed(() =>
    pdbIndicatorOptions.value.filter((item) =>
      isAllowedByComponentRule(item, componentRuleMode.value),
    ),
  );

  const globalComponentOptions = computed(() =>
    filteredPdbIndicatorOptions.value.map((item) => ({
      label: item?.shortLabel || item?.deskripsi || "",
      fullLabel: item?.isHeader ? item?.fullLabel || item?.deskripsi || "" : "",
      value: String(item.kode),
      isHeader: !!item?.isHeader,
    })),
  );

  const activeStaticIndicator = computed(
    () =>
      filteredPdbIndicatorOptions.value.find(
        (item) => String(item.kode) === String(staticComponent.value),
      ) ?? null,
  );

  const activeStaticDataset = computed(() => {
    const component = activeStaticIndicator.value;
    if (!isLivePdbSource(component?.mappedSource)) return activeStaticDatasetRef.value;

    return {
      id: `pdb-regional-${component.kode}`,
      apiCode: String(component.kode),
      indicatorName: component.deskripsi,
      source: "pdb",
      componentSource: component.mappedSource,
      valueUnitLabel: "Juta Rupiah",
      growthUnitLabel: "%",
    };
  });

  const activeMappedSource = computed(() =>
    String(activeStaticIndicator.value?.mappedSource ?? ""),
  );

  const getDynamicCacheKey = ({ source, kode }) =>
    `${getProvinceKey()}-${String(source).toLowerCase()}-${String(kode)}`;

  // const getCachedDynamicDataset = async (item) => {
  //   const key = getDynamicCacheKey({
  //     source: item.source,
  //     kode: item.kode,
  //   });

  //   if (dynamicDatasetCache.has(key)) return dynamicDatasetCache.get(key);

  //   const dataset = await buildDynamicDatasetFromApi({
  //     source: item.source,
  //     kode: item.kode,
  //     deskripsi: item.deskripsi,
  //     satuan: item.satuan,
  //     province: getProvinceKey(),
  //   });

  //   const mergedDataset = dataset
  //     ? {
  //         ...dataset,
  //         kode: dataset?.kode ?? item?.kode ?? "",
  //         apiCode: dataset?.apiCode ?? item?.kode ?? "",
  //         sourceCode: dataset?.sourceCode ?? item?.kode ?? "",
  //         satuan: dataset?.satuan ?? item?.satuan ?? "",
  //         deskripsi: dataset?.deskripsi ?? item?.deskripsi ?? "",
  //         indicatorName:
  //           dataset?.indicatorName ??
  //           item?.deskripsi ??
  //           dataset?.deskripsi ??
  //           "",
  //         meta: {
  //           ...(dataset?.meta ?? {}),
  //           kode: dataset?.meta?.kode ?? item?.kode ?? "",
  //           satuan: dataset?.meta?.satuan ?? item?.satuan ?? "",
  //           deskripsi: dataset?.meta?.deskripsi ?? item?.deskripsi ?? "",
  //         },
  //       }
  //     : null;

  //   if (mergedDataset) {
  //     dynamicDatasetCache.set(key, mergedDataset);
  //   }

  //   return mergedDataset;
  // };

  const getCachedDynamicDataset = async (
    item,
    entryOverride = null,
    nationalEntry = null,
  ) => {
    const key = getDynamicCacheKey({
      source: item.source,
      kode: item.kode,
    });

    if (dynamicDatasetCache.has(key)) return dynamicDatasetCache.get(key);

    const dataset = await buildDynamicDatasetFromApi({
      source: item.source,
      kode: item.kode,
      deskripsi: item.deskripsi,
      satuan: item.satuan,
      province: getProvinceKey(),
      entryOverride,
      nationalEntry,
    });

    const mergedDataset = dataset
      ? {
          ...dataset,
          kode: dataset?.kode ?? item?.kode ?? "",
          apiCode: dataset?.apiCode ?? item?.kode ?? "",
          sourceCode: dataset?.sourceCode ?? item?.kode ?? "",
          satuan: dataset?.satuan ?? item?.satuan ?? "",
          deskripsi: dataset?.deskripsi ?? item?.deskripsi ?? "",
          indicatorName:
            dataset?.indicatorName ??
            item?.deskripsi ??
            dataset?.deskripsi ??
            "",
          meta: {
            ...(dataset?.meta ?? {}),
            kode: dataset?.meta?.kode ?? item?.kode ?? "",
            satuan: dataset?.meta?.satuan ?? item?.satuan ?? "",
            deskripsi: dataset?.meta?.deskripsi ?? item?.deskripsi ?? "",
          },
        }
      : null;

    if (mergedDataset) {
      dynamicDatasetCache.set(key, mergedDataset);
    }

    return mergedDataset;
  };

  const getCachedStaticDataset = async ({ kode, deskripsi, measure }) => {
    const key = `${getProvinceKey()}-pdb-static-${String(kode)}-${String(measure)}`;

    if (staticDatasetCache.has(key)) return staticDatasetCache.get(key);

    const dataset = await buildPdbStaticDatasetFromComponent({
      kode,
      deskripsi,
      measure,
      province: getProvinceKey(),
    });

    if (dataset) {
      staticDatasetCache.set(key, dataset);
    }

    return dataset;
  };

  const loadPdbComponentOptions = async () => {
    try {
      const indikatorPdb = await fetchIndicatorsBySource("pdb");
      const mapped = buildPdbComponentMappings(indikatorPdb);
      const componentsBySource = await fetchRegionalPdbComponents(getPdbCatalogRegion());
      pdbIndicatorOptions.value = mapped.flatMap((item) => {
        const liveComponents = componentsBySource[item.mappedSource];
        if (!liveComponents) return [item];
        return item.isHeader ? liveComponents : [];
      });

      const filtered = filteredPdbIndicatorOptions.value;

      if (filtered.length && !activeStaticIndicator.value) {
        staticComponent.value = String(filtered[0].kode);
      } else if (!filtered.length) {
        staticComponent.value = "";
      }
    } catch (err) {
      console.error("Gagal load indikator PDB", err);
      pdbIndicatorOptions.value = [];
      staticComponent.value = "";
    }
  };

  const loadCardsFromMappedSource = async () => {
    const requestId = ++cardsRequestId;
    const source = activeMappedSource.value;
    const province = getProvinceKey();
    const hasAggregatedIndicators = hasRegionalAggregatedIndicators(source);
    const regionalProvinceMap = hasAggregatedIndicators ? getRegionalProvinceMap() : {};
    const provinces = Object.keys(regionalProvinceMap);
    isLoadingCards.value = true;
    regionalIndicatorLoadFailed.value = false;

    try {
      // const isRegional = source === "pkrt" && province !== "indonesia";

      // =========================================================
      // Penentuan mode regional dengan data aktual pkrt dan pkp dulu
      // =========================================================
      const isRegional =
        source === "pkrt" && province !== "indonesia";
      // =========================================================

      if (!source) {
        cards.value = [];
        activeSource.value = "";
        chartStore.selectedDataset = [];
        await nextTick();
        return;
      }

      if (hasAggregatedIndicators && activeSource.value !== source) {
        cards.value = [];
        chartStore.selectedDataset = [];
      }
      activeSource.value = source;

      if (hasAggregatedIndicators) {
        const failedProvinces = await loadRegionalAggregatedDataBatch(source, regionalProvinceMap);
        if (requestId !== cardsRequestId) return;
        regionalIndicatorLoadFailed.value = failedProvinces.length > 0;
      }

      const indikator =
        source === "pkrt"
          ? isRegional
            ? fetchRegionalPkrtIndicators(province)
            : fetchNationalPkrtIndicators()
          : hasAggregatedIndicators
            ? fetchRegionalAggregatedIndicatorOptions(source, provinces)
            : await fetchIndicatorsBySource(source);
      if (requestId !== cardsRequestId) return;
      // =========================================================

      dynamicIndicatorUnitMap.value = indikator.reduce((acc, item) => {
        const unit = String(item?.satuan ?? item?.unit ?? "").trim();
        const kode = String(
          item?.kode ?? item?.code ?? item?.apiCode ?? "",
        ).trim();
        const nama = normalizeTextKey(item?.deskripsi ?? "");

        if (kode) acc[kode] = unit;
        if (nama) acc[`name:${nama}`] = unit;

        return acc;
      }, {});

      const datasets = await mapWithConcurrency(
        indikator.map((item) => ({
          ...item,
          source,
        })),
        // async (item) => await getCachedDynamicDataset(item),
        async (item) => {

          // const entryOverride = isRegional
          //   ? getRegionalPkrtIndicator(province, String(item.kode))
          //   : null;

          // const nationalEntry =
          //   source === "pkrt" && !isRegional
          //     ? buildNationalPkrtEntry(String(item.kode))
          //     : null;

          // =========================================================
          // Conditional untuk mengambil data pkrt dan pkp
          // =========================================================
          const entryOverride = hasAggregatedIndicators
            ? provinces.map((code) => getRegionalAggregatedIndicator(source, code, item.kode)).find(Boolean)
            : isRegional ? getRegionalPkrtIndicator(province, item.kode) : null;

          const nationalEntry =
            !isRegional && source === "pkrt" ? buildNationalPkrtEntry(item.kode) : null;
          // =========================================================

          return await getCachedDynamicDataset(
            item,
            entryOverride,
            nationalEntry,
          );
        },
        3,
      );
      if (requestId !== cardsRequestId) return;

      const validDatasets = datasets.filter((item) => item && item.id);

      const enrichedDatasets = validDatasets.map((dataset) => {
        if (dataset.source === "pkrt") {
          return {
            ...dataset,
            regionalData: buildRegionalDataForIndicator(dataset.apiCode),
          };
        }

        if (hasAggregatedIndicators) {
          return {
            ...dataset,
            regionalData: buildRegionalDataForAggregatedIndicator(source, dataset.apiCode),
          };
        }

        return dataset;
      });

      // cards.value = validDatasets;
      cards.value = enrichedDatasets;

      if (enrichedDatasets.length) {
        const first = enrichedDatasets[0];

        chartStore.initPrimary(first);
        chartStore.setMeasure(first.id, "nilai");

        if (first?.aggregationAvailability?.allowMonthly) {
          chartStore.setAggregation(first.id, "monthly");
        } else if (first?.aggregationAvailability?.allowQuarterly) {
          chartStore.setAggregation(first.id, "quarterly");
        } else if (first?.aggregationAvailability?.allowYearly) {
          chartStore.setAggregation(first.id, "yearly");
        } else if (
          String(first?.apiFreqPrefix ?? first?.apiCode ?? "")
            .charAt(0)
            .toUpperCase() !== "Q" &&
          first.rawFrequency === "monthly"
        ) {
          chartStore.setAggregation(first.id, "monthly");
        } else if (
          first.rawFrequency === "monthly" ||
          first.rawFrequency === "quarterly"
        ) {
          chartStore.setAggregation(first.id, "quarterly");
        } else {
          chartStore.setAggregation(first.id, "yearly");
        }
      } else {
        cards.value = [];
        chartStore.selectedDataset = [];
      }

      await nextTick();
      await nextTick();
    } catch (err) {
      if (requestId !== cardsRequestId) return;
      console.error("Gagal load data source terpilih", err);
      cards.value = [];
      activeSource.value = "";
      chartStore.selectedDataset = [];
    } finally {
      await nextTick();
      if (requestId === cardsRequestId) isLoadingCards.value = false;
    }
  };

  const loadActiveStaticDataset = async () => {
    try {
      const component = activeStaticIndicator.value;
      if (!component || isLivePdbSource(component.mappedSource)) {
        activeStaticDatasetRef.value = null;
        return;
      }

      const dataset = await getCachedStaticDataset({
        kode: component.kode,
        deskripsi: component.deskripsi,
        measure: staticMeasure.value,
      });

      activeStaticDatasetRef.value = dataset ?? null;
    } catch (err) {
      console.error("Gagal load dataset statis aktif", err);
      activeStaticDatasetRef.value = null;
    }
  };

  const reloadBySelectedComponent = async () => {
    chartStore.clearAllCompareConfigs();
    staticMeasure.value = "nilai";

    await loadCardsFromMappedSource();
    await loadActiveStaticDataset();

    if (isLivePdbSource(activeMappedSource.value)) {
      return { staticPeriod: "quarterly", staticMethod: "qtoq" };
    }

    if (activeStaticDatasetRef.value) {
      if (
        (activeStaticDatasetRef.value?.derivedPeriods?.quarterly?.length ?? 0) >
        0
      ) {
        return {
          staticPeriod: "quarterly",
          staticMethod: "qtoq",
        };
      }

      return {
        staticPeriod: "yearly",
        staticMethod: "annual",
      };
    }

    return {
      staticPeriod: "quarterly",
      staticMethod: "qtoq",
    };
  };

  const resetAllDataState = () => {
    cardsRequestId++;
    isLoadingCards.value = false;
    regionalIndicatorLoadFailed.value = false;
    activeStaticDatasetRef.value = null;
    cards.value = [];
    activeSource.value = "";
    chartStore.selectedDataset = [];
  };

  return {
    pdbIndicatorOptions,
    activeSource,
    activeStaticDatasetRef,
    activeStaticDataset,
    activeStaticIndicator,
    activeMappedSource,
    dynamicIndicatorUnitMap,
    cards,
    isLoadingCards,
    regionalIndicatorLoadFailed,
    filteredPdbIndicatorOptions,
    globalComponentOptions,

    loadPdbComponentOptions,
    loadCardsFromMappedSource,
    loadActiveStaticDataset,
    reloadBySelectedComponent,
    resetAllDataState,
  };
}

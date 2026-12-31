import { computed, ref, shallowRef, watch } from "vue";
import { fetchRegionalPdbBatch, isLivePdbSource } from "../services/pdbAPI";
import { retryRegionalRequest } from "../services/retryRegionalRequest";
import { dedupePeriods } from "../utils/chartHelpers";

export function usePdbComponentSeries({
  activeMappedSource,
  staticComponent,
  staticMeasure,
  staticPeriod,
  staticMethod,
  provinceCodeMap,
  regionAxisCodes,
}) {
  const result = shallowRef(null);
  const retryCount = ref(0);
  const historyContext = ref("");
  const historyLoading = ref(false);
  const cache = new Map();
  const pending = new Map();
  const request = computed(() => {
    if (!isLivePdbSource(activeMappedSource.value) || !staticPeriod.value) return null;

    return {
      kode: Number(staticComponent.value),
      source: activeMappedSource.value,
      measure: staticMeasure.value,
      aggregation: staticPeriod.value,
      method: staticMeasure.value === "pertumbuhan"
        ? staticPeriod.value === "yearly" ? "annual" : staticMethod.value || "qtoq"
        : "",
      provinces: regionAxisCodes.value.map((province) => [
        province,
        provinceCodeMap.value[province] ?? null,
      ]),
    };
  });
  const requestKey = computed(() => JSON.stringify(request.value));
  const filterContext = computed(() => {
    if (!request.value) return "";
    const { provinces, ...filters } = request.value;
    return JSON.stringify(filters);
  });
  const activeResult = computed(() =>
    result.value?.key === requestKey.value ? result.value : null,
  );

  watch([requestKey, retryCount, historyContext], async ([key], _, onCleanup) => {
    const selection = request.value;
    if (!selection) return;

    const { provinces, source, ...filters } = selection;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    const regions = [...new Set((source === "pkrt"
      ? Object.values(provinceCodeMap.value)
      : provinces.map(([, region]) => region)).filter(Boolean))].sort();
    const snapshot = historyContext.value !== filterContext.value;
    const filterKey = JSON.stringify([source, filters, snapshot]);
    historyLoading.value = !snapshot;
    try {
      let entry = cache.get(filterKey);
      if (!entry || entry.expires <= Date.now()) {
        entry = { points: new Map(), expires: Date.now() + 120_000 };
        cache.delete(filterKey);
        cache.set(filterKey, entry);
        if (cache.size > 32) cache.delete(cache.keys().next().value);
      }
      const missing = regions.filter((region) => !entry.points.has(region));
      if (missing.length) {
        const batchKey = JSON.stringify([filterKey, missing]);
        if (!pending.has(batchKey)) {
          const request = retryRegionalRequest(() =>
            fetchRegionalPdbBatch({ ...filters, source, regions: missing, snapshot }),
          ).finally(() => pending.delete(batchKey));
          pending.set(batchKey, request);
        }
        const data = await pending.get(batchKey);
        for (const region of missing) entry.points.set(region, data.get(region));
      }
      if (!controller.signal.aborted) result.value = {
        key,
        byProvince: new Map(provinces.map(([province, region]) => [province, entry.points.get(region)])),
        failed: false,
        historyLoaded: !snapshot,
      };
    } catch {
      if (!controller.signal.aborted) {
        if (activeResult.value) result.value = { ...activeResult.value, failed: true };
        else result.value = { key, byProvince: new Map(), failed: true };
      }
    } finally {
      if (!controller.signal.aborted) historyLoading.value = false;
    }
  }, { immediate: true });

  const periods = computed(() =>
    dedupePeriods(
      Array.from(activeResult.value?.byProvince.values() ?? [])
        .flatMap((points) => [...(points?.keys() ?? [])]),
    ),
  );
  const valueAtPeriod = (province, period) =>
    activeResult.value?.byProvince.get(province)?.get(period) ?? null;
  const statusForPeriod = (period) => {
    if (!request.value) return "";
    if (!activeResult.value) return "Memuat data komponen PDB…";
    const available = request.value.provinces.filter(
      ([province]) => valueAtPeriod(province, period) !== null,
    ).length;
    if (!available) {
      return activeResult.value.failed
        ? "Data komponen PDB gagal dimuat."
        : "Data komponen PDB belum tersedia untuk periode ini.";
    }
    return available < request.value.provinces.length
      ? "Data komponen PDB untuk periode ini hanya tersedia di sebagian provinsi."
      : "";
  };

  const failed = computed(() => activeResult.value?.failed === true);
  const isReady = computed(() => !request.value || !!activeResult.value);
  const retry = () => {
    result.value = null;
    retryCount.value++;
  };

  const historyLoaded = computed(() => !!activeResult.value?.historyLoaded);
  const loadHistory = () => {
    if (historyContext.value === filterContext.value) retryCount.value++;
    else historyContext.value = filterContext.value;
  };
  return { periods, valueAtPeriod, statusForPeriod, failed, isReady, retry, historyLoaded, historyLoading, loadHistory };
}

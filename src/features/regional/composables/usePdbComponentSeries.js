import { computed, ref, shallowRef, watch } from "vue";
import { fetchPdbComponentSeries, fetchPkrtPdbBatch, isLivePdbSource } from "../services/pdbAPI";
import { retryRegionalRequest } from "../services/retryRegionalRequest";
import { mapWithConcurrency } from "../utils/asyncHelpers";
import { dedupePeriods } from "../utils/chartHelpers";
import { hasRegionalAggregatedIndicators } from "../utils/pdbHelpers";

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
  const cache = new Map();
  const pkrtCache = new Map();
  const pkrtPending = new Map();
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
  const activeResult = computed(() =>
    result.value?.key === requestKey.value ? result.value : null,
  );

  watch([requestKey, retryCount], async ([key], _, onCleanup) => {
    const selection = request.value;
    if (!selection) return;

    const { provinces, source, ...filters } = selection;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    if (source === "pkrt") {
      const regions = [...new Set(Object.values(provinceCodeMap.value).filter(Boolean))].sort();
      const batchKey = JSON.stringify([regions, filters]);
      try {
        let points = pkrtCache.get(batchKey)?.points;
        if (!points || pkrtCache.get(batchKey).expires <= Date.now()) {
          if (!pkrtPending.has(batchKey)) {
            const pending = retryRegionalRequest(() => fetchPkrtPdbBatch({ ...filters, regions }))
              .then((data) => {
                pkrtCache.delete(batchKey);
                pkrtCache.set(batchKey, { points: data, expires: Date.now() + 120_000 });
                if (pkrtCache.size > 32) pkrtCache.delete(pkrtCache.keys().next().value);
                return data;
              })
              .finally(() => pkrtPending.delete(batchKey));
            pkrtPending.set(batchKey, pending);
          }
          points = await pkrtPending.get(batchKey);
        }
        if (!controller.signal.aborted) result.value = {
          key, byProvince: new Map(provinces.map(([province, region]) => [province, points.get(region)])),
          failed: false,
        };
      } catch (error) {
        if (!controller.signal.aborted) result.value = { key, byProvince: new Map(), failed: true };
      }
      return;
    }
    const responses = await mapWithConcurrency(provinces, async ([province, kodeWilayah]) => {
      if (!kodeWilayah || controller.signal.aborted) return { province };
      const cacheKey = JSON.stringify([kodeWilayah, filters]);
      try {
        const cached = cache.get(cacheKey);
        if (cached) return { province, points: cached };
        const fetchSeries = () => fetchPdbComponentSeries({
          ...filters,
          kodeWilayah,
          signal: controller.signal,
        });
        const points = await (hasRegionalAggregatedIndicators(source)
          ? retryRegionalRequest(fetchSeries, controller.signal)
          : fetchSeries());
        if (points.size) cache.set(cacheKey, points);
        return { province, points };
      } catch (error) {
        return { province, failed: error.response?.status !== 404 };
      }
    });

    if (controller.signal.aborted) return;
    result.value = {
      key,
      byProvince: new Map(responses.map(({ province, points }) => [province, points])),
      failed: responses.some(({ failed }) => failed),
    };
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

  return { periods, valueAtPeriod, statusForPeriod, failed, isReady, retry };
}

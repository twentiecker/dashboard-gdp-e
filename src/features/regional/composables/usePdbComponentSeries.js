import { computed, ref, shallowRef, watch } from "vue";
import { fetchPdbComponentSeries, isLivePdbSource } from "../services/pdbAPI";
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
  const retry = () => {
    result.value = null;
    retryCount.value++;
  };

  return { periods, valueAtPeriod, statusForPeriod, failed, retry };
}

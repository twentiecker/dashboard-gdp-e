import api from "@/services/api";

const componentGroups = [
  { source: "pkrt", kode: 10000, shortLabel: "PKRT", deskripsi: "Pengeluaran Konsumsi Rumah Tangga" },
  { source: "pkp", kode: 30000, shortLabel: "PKP", deskripsi: "Pengeluaran Konsumsi Pemerintah" },
  { source: "pmtb", kode: 40000, shortLabel: "PMTB", deskripsi: "Pembentukan Modal Tetap Bruto" },
];

export const isLivePdbSource = (source) =>
  componentGroups.some((group) => group.source === source);

export async function fetchRegionalPdbComponents(kodeWilayah) {
  let indicators = [];
  if (kodeWilayah) {
    try {
      const { data } = await api.get("/api/v1/pdb/indikator", {
        params: { kode_wilayah: kodeWilayah },
        timeout: 15000,
      });
      indicators = data;
    } catch (err) {
      console.error("Gagal load daftar komponen Regional dari PDB", err);
    }
  }

  return Object.fromEntries(componentGroups.map(({ source, kode, shortLabel, deskripsi }) => {
    const parent = indicators.find((item) => item.kode === kode) ?? { kode, deskripsi };
    const children = indicators
      .filter((item) => item.kode > kode && item.kode < kode + 10000)
      .sort((a, b) => a.kode - b.kode);
    return [source, [
      { ...parent, mappedSource: source, shortLabel, isHeader: true },
      ...children.map((item) => ({ ...item, mappedSource: source, shortLabel: item.deskripsi })),
    ]];
  }));
}

export async function fetchPdbComponentSeries({
  kodeWilayah,
  kode,
  measure,
  aggregation,
  method,
  signal,
}) {
  const isGrowth = measure === "pertumbuhan";
  const yearly = aggregation === "yearly";
  const growthType = yearly ? "annual" : method || "qtoq";
  const path = isGrowth ? "growth/chart" : yearly ? "annual/chart" : "chart";
  const params = {
    kode_wilayah: kodeWilayah,
    kode,
    jenis: isGrowth ? "ADHK" : "ADHB",
    ...(isGrowth ? { type: growthType } : {}),
  };
  const { data } = await api.get(`/api/v1/pdb/${path}`, {
    params,
    signal,
    timeout: 15000,
  });

  const values = isGrowth
    ? data.series?.find(({ name }) => name === `${growthType}_growth`)?.data
    : data.series?.[0]?.data;
  const points = new Map();
  (data.xAxis ?? []).forEach((period, index) => {
    const value = values?.[index];
    if (Number.isFinite(value)) points.set(String(period), value);
  });
  return points;
}

export async function fetchRegionalPdbBatch({ source, regions, kode, measure, aggregation, method, snapshot, signal }) {
  const params = new URLSearchParams({ kode, measure, aggregation });
  if (snapshot) params.set("snapshot", "true");
  if (method) params.set("method", method);
  [...new Set(regions)].sort().forEach((region) => params.append("wilayah", region));
  const { data } = await api.get(`/api/v1/regional/${source}/pdb?${params}`, { signal, timeout: 15000 });
  return new Map(Object.entries(data.regions).map(([region, series]) => [
    region, new Map(series.periods.flatMap((period, index) =>
      Number.isFinite(series.data[index]) ? [[period, series.data[index]]] : [],
    )),
  ]));
}

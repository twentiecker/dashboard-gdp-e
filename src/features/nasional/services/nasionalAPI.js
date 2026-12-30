import api from "@/services/api";
import { buildAggregationAvailability, toShortCode } from "./pkrtAPI";

const CACHE_TTL = 45_000;
const CACHE_LIMIT = 64;
const cache = new Map();
const pending = new Map();

function cacheResponse(key, value) {
  cache.delete(key);
  cache.set(key, { value, expires: Date.now() + CACHE_TTL });
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
}

function request(path, params) {
  const key = `${path}?${params}`;
  const hit = cache.get(key);
  if (hit?.expires > Date.now()) {
    cache.delete(key);
    cache.set(key, hit);
    return Promise.resolve(hit.value);
  }
  if (pending.has(key)) return pending.get(key);
  const promise = api.get(key).then(({ data }) => {
    cacheResponse(key, data);
    if (path.endsWith("/dashboard") && !params.has("komponen") && data.context.komponen != null) {
      const resolved = new URLSearchParams(params);
      resolved.set("komponen", data.context.komponen);
      cacheResponse(`${path}?${resolved}`, data);
    }
    return data;
  }).finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}

export function fetchDashboard(wilayah, komponen) {
  const params = new URLSearchParams({ wilayah, range: "8Y" });
  if (komponen) params.set("komponen", komponen);
  return request("/api/v1/nasional/dashboard", params);
}

export function fetchSeries(wilayah, source, codes, measure = "nilai") {
  const params = new URLSearchParams({ wilayah, source, range: "8Y", measure });
  [...new Set(codes.map(String))].sort().forEach((code) => params.append("kode", code));
  return request("/api/v1/nasional/series", params);
}

export function toChartDataset(entry) {
  if (!entry) return null;
  const { source, deskripsi, satuan, freq, konversi, jenis, preview } = entry;
  const kode = String(entry.kode);
  const isPdb = source === "pdb";
  const frequencies = ["monthly", "quarterly", "yearly"];
  const growth = (method) => ({
    periods: entry.growth[method]?.periods ?? [],
    data: entry.growth[method]?.values ?? [],
  });
  return {
    id: isPdb ? `pdb-static-${kode}-${jenis}` : `${source}-${kode}`,
    label: kode,
    indicatorName: deskripsi,
    groupCode: isPdb ? kode : toShortCode(source, kode, deskripsi),
    source,
    kode,
    apiCode: kode,
    sourceCode: kode,
    apiFreqPrefix: kode.charAt(0).toUpperCase(),
    deskripsi,
    satuan,
    unit: satuan,
    valueUnitLabel: satuan,
    growthUnitLabel: "%",
    kodeMeta: { freq, konversi },
    meta: { kode, source, deskripsi, satuan, freq, konversi },
    rawFrequency: entry.initialFrequency,
    aggregationAvailability: isPdb ? undefined : buildAggregationAvailability({ freq, konversi }),
    preview,
    derivedPeriods: Object.fromEntries(
      frequencies.map((frequency) => [frequency, entry.series[frequency]?.periods ?? []]),
    ),
    series: Object.fromEntries(
      frequencies.map((frequency) => [frequency, entry.series[frequency]?.values ?? []]),
    ),
    growth: {
      monthly: { mtom: growth("mtom"), yony_m: growth("yony_m"), ytod: growth("ytod") },
      quarterly: { qtoq: growth("qtoq"), yony: growth("yony"), ctoc: growth("ctoc") },
      yearly: growth("annual"),
    },
    tension: 0.4,
  };
}

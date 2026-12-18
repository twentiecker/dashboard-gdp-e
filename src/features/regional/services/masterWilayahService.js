import api from "../../../services/api";

export const getProvinceMaster = async () => {
  const response = await api.get("/api/v1/master-wilayah/provinsi");
  return response.data;
};

const normalizeName = (value) => {
  return String(value ?? "")
    .toLowerCase()
    .trim()
    .replace(/^kep\.\s*/i, "kepulauan ")
    .replace(/^dki\s+/i, "dki ")
    .replace(/\s+/g, " ");
};

export const buildProvinceCodeMap = (
  provinceMaster = [],
  provinceOptions = [],
) => {
  const masterByName = new Map(
    provinceMaster.map((item) => [
      normalizeName(item.nama_wilayah),
      item.kode_wilayah,
    ]),
  );

  return Object.fromEntries(
    provinceOptions
      .filter((option) => option.value !== "indonesia")
      .map((option) => [
        option.value,
        masterByName.get(normalizeName(option.label)) ?? null,
      ]),
  );
};

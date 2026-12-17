// export const extractLeadingMarker = (text = "") => {
//   const clean = String(text ?? "").trim();
//   return clean.match(/^\s*(\d+\.|[a-zA-Z]\.)\s*/)?.[1] ?? "";
// };

// export const stripLeadingMarker = (text = "") => {
//   return String(text ?? "")
//     .replace(/^\s*(\d+\.|[a-zA-Z]\.)\s*/i, "")
//     .trim();
// };

// export const getComponentAcronym = (text = "") => {
//   const clean = stripLeadingMarker(text).toUpperCase();

//   if (clean.startsWith("PENGELUARAN KONSUMSI RUMAHTANGGA")) return "PKRT";
//   if (clean.startsWith("PENGELUARAN KONSUMSI LNPRT")) return "LNPRT";
//   if (clean.startsWith("PENGELUARAN KONSUMSI PEMERINTAH")) return "PKP";
//   if (clean.startsWith("PEMBENTUKAN MODAL TETAP BRUTO")) return "PMTB";
//   if (clean.startsWith("PERUBAHAN INVENTORI")) return "PI";
//   if (clean.startsWith("EKSPOR BARANG DAN JASA")) return "EKSPOR";
//   if (clean.startsWith("IMPOR BARANG DAN JASA")) return "IMPOR";

//   return stripLeadingMarker(text);
// };

// export const resolveHeaderSource = (headerText = "") => {
//   const acronym = getComponentAcronym(headerText);

//   if (acronym === "PKRT") return "pkrt";
//   if (acronym === "PKP") return "pkp";
//   if (acronym === "PMTB") return "pmtb";
//   if (acronym === "EKSPOR" || acronym === "IMPOR") return "eksim";

//   return "";
// };

// export const shortenComponentLabel = (text = "") => {
//   return getComponentAcronym(text);
// };

// export const formatComponentOptionLabel = (item) => {
//   const deskripsi = String(item?.deskripsi ?? "").trim();
//   const marker = extractLeadingMarker(deskripsi);

//   if (/^\d+\.$/.test(marker)) {
//     return shortenComponentLabel(deskripsi);
//   }

//   return deskripsi.replace(/^[a-z]\.\s*/i, "").trim();
// };

const PDB_HEADER_MAP = {
  10000: {
    source: "pkrt",
    shortLabel: "PKRT",
  },
  20000: {
    source: "lnprt",
    shortLabel: "LNPRT",
  },
  30000: {
    source: "pkp",
    shortLabel: "PKP",
  },
  40000: {
    source: "pmtb",
    shortLabel: "PMTB",
  },
  50000: {
    source: "inventori",
    shortLabel: "PI",
  },
  60000: {
    source: "eksim",
    shortLabel: "EKSPOR",
  },
  70000: {
    source: "eksim",
    shortLabel: "IMPOR",
  },
  80000: {
    source: "",
    shortLabel: "NET EKSPOR",
  },
  90000: {
    source: "",
    shortLabel: "PDRB",
  },
};

// export const resolveEndpointSource = (source, kode) => {
//   if (source !== "pdb") {
//     return source;
//   }

//   const header = PDB_HEADER_MAP[String(kode).charAt(0) + "0000"];

//   // console.log(header?.source || source);

//   return header?.source || source;
// };

// export const normalizeComponentCode = (kode) => {
//   const code = String(kode);

//   if (code.length !== 5) return kode;

//   return Number(code.charAt(0) + "0000");
// };

// const PDB_HEADER_MAP = {
//   1: {
//     source: "pkrt",
//     shortLabel: "PKRT",
//   },
//   2: {
//     source: "lnprt",
//     shortLabel: "LNPRT",
//   },
//   3: {
//     source: "pkp",
//     shortLabel: "PKP",
//   },
//   4: {
//     source: "pmtb",
//     shortLabel: "PMTB",
//   },
//   5: {
//     source: "inventori",
//     shortLabel: "PI",
//   },
//   6: {
//     source: "eksim",
//     shortLabel: "EKSPOR",
//   },
//   7: {
//     source: "eksim",
//     shortLabel: "IMPOR",
//   },
//   8: {
//     source: "",
//     shortLabel: "NET EKSPOR",
//   },
//   9: {
//     source: "",
//     shortLabel: "PDRB",
//   },
// };

// export const getPdbHeader = (kode) => {
//   return (
//     PDB_HEADER_MAP[kode] ??
//     PDB_HEADER_MAP[String(kode).charAt(0) + "0000"] ?? {
//       source: "",
//       shortLabel: "",
//     }
//   );
// };

export const buildPdbComponentMappings = (items = []) => {
  let currentHeaderText = "";
  let currentHeaderShort = "";
  let currentHeaderSource = "";

  return items.map((item) => {
    const rawDeskripsi = String(item?.deskripsi ?? "").trim();
    // const marker = extractLeadingMarker(rawDeskripsi);
    // const isHeader = /^\d+\.$/.test(marker);
    // const isSub = /^[a-zA-Z]\.$/.test(marker);
    const kode = String(item.kode);
    const headerConfig = PDB_HEADER_MAP[kode];
    const isHeader = Boolean(headerConfig);
    // const isHeader = !!headerConfig;

    // if (isHeader) {
    //   currentHeaderText = stripLeadingMarker(rawDeskripsi);
    //   currentHeaderShort = getComponentAcronym(rawDeskripsi);
    //   currentHeaderSource = resolveHeaderSource(rawDeskripsi);

    //   return {
    //     ...item,
    //     marker,
    //     isHeader: true,
    //     isSub: false,
    //     deskripsi: currentHeaderText,
    //     shortLabel: currentHeaderShort,
    //     fullLabel: currentHeaderText,
    //     parentHeaderText: currentHeaderText,
    //     parentHeaderShort: currentHeaderShort,
    //     mappedSource: currentHeaderSource,
    //   };
    // }

    if (isHeader) {
      currentHeaderText = rawDeskripsi;
      currentHeaderShort = headerConfig.shortLabel;
      currentHeaderSource = headerConfig.source;

      // return {
      //   ...item,
      //   isHeader: true,
      //   isSub: false,

      //   shortLabel: headerConfig.shortLabel,
      //   fullLabel: rawDeskripsi,

      //   parentHeaderText: rawDeskripsi,
      //   parentHeaderShort: headerConfig.shortLabel,

      //   mappedSource: headerConfig.source,
      // };
    }

    return {
      ...item,

      isHeader,
      isSub: false,

      shortLabel: isHeader ? headerConfig.shortLabel : rawDeskripsi,

      fullLabel: rawDeskripsi,

      parentHeaderText: isHeader ? rawDeskripsi : currentHeaderText,

      parentHeaderShort: isHeader
        ? headerConfig.shortLabel
        : currentHeaderShort,

      mappedSource: isHeader ? headerConfig.source : currentHeaderSource,
    };

    // if (isSub) {
    //   const cleanSub = stripLeadingMarker(rawDeskripsi);

    //   return {
    //     ...item,
    //     marker,
    //     isHeader: false,
    //     isSub: true,
    //     deskripsi: cleanSub,
    //     shortLabel: cleanSub,
    //     fullLabel: cleanSub,
    //     parentHeaderText: currentHeaderText,
    //     parentHeaderShort: currentHeaderShort,
    //     mappedSource: currentHeaderSource,
    //   };
    // }

    // const cleanText = stripLeadingMarker(rawDeskripsi);

    // return {
    //   ...item,
    //   marker,
    //   isHeader: false,
    //   isSub: false,
    //   deskripsi: cleanText,
    //   shortLabel: cleanText,
    //   fullLabel: cleanText,
    //   parentHeaderText: currentHeaderText,
    //   parentHeaderShort: currentHeaderShort,
    //   mappedSource: currentHeaderSource,
    // };

    // return {
    //   ...item,

    //   isHeader: false,
    //   isSub: false,

    //   shortLabel: rawDeskripsi,
    //   fullLabel: rawDeskripsi,

    //   parentHeaderText: currentHeaderText,
    //   parentHeaderShort: currentHeaderShort,

    //   mappedSource: currentHeaderSource,
    // };
  });
};

export const isAllowedByComponentRule = (item, ruleMode) => {
  const mode = String(ruleMode ?? "admin").toLowerCase();

  if (mode === "admin") return true;

  const source = String(item?.mappedSource ?? "").toLowerCase();

  if (mode === "xm") {
    return source === "eksim";
  }

  return source === mode;
};

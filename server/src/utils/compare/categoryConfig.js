const normalizeSlug = (value = "") =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[đĐ]/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const CATEGORY_ALIASES = {
  "dien-thoai": { code: "smartphone", label: "smartphone", isSmartphone: true },
  "ien-thoai": { code: "smartphone", label: "smartphone", isSmartphone: true },
  smartphone: { code: "smartphone", label: "smartphone", isSmartphone: true },
  phone: { code: "smartphone", label: "smartphone", isSmartphone: true },
  mobile: { code: "smartphone", label: "smartphone", isSmartphone: true },
  dtdd: { code: "smartphone", label: "smartphone", isSmartphone: true },
  "tai-nghe": { code: "tai-nghe", label: "tai nghe", isSmartphone: false },
  headphone: { code: "tai-nghe", label: "tai nghe", isSmartphone: false },
  "day-sac": { code: "day-sac", label: "dây sạc", isSmartphone: false },
  "pin-dien-thoai": { code: "pin-dien-thoai", label: "pin điện thoại", isSmartphone: false },
  "the-nho": { code: "the-nho", label: "thẻ nhớ", isSmartphone: false },
  "dong-ho": { code: "dong-ho", label: "đồng hồ", isSmartphone: false },
  "ong-ho": { code: "dong-ho", label: "đồng hồ", isSmartphone: false },
  smartwatch: { code: "dong-ho", label: "đồng hồ thông minh", isSmartphone: false },
  tivi: { code: "tivi", label: "tivi", isSmartphone: false },
  tv: { code: "tivi", label: "tivi", isSmartphone: false },
  laptop: { code: "laptop", label: "laptop", isSmartphone: false },
  macbook: { code: "laptop", label: "laptop", isSmartphone: false },
  tablet: { code: "tablet", label: "máy tính bảng", isSmartphone: false },
  ipad: { code: "tablet", label: "máy tính bảng", isSmartphone: false },
  "phu-kien": { code: "phu-kien", label: "phụ kiện", isSmartphone: false },
};

const DEFAULT_CATEGORY = { code: "smartphone", label: "smartphone", isSmartphone: true };

const resolveProductCategory = (product = {}, { categoryDoc = null, productTypeDoc = null } = {}) => {
  const componentTypeRaw = String(product?.componentType || "").trim();
  const categorySlugOrName =
    categoryDoc?.slug ||
    categoryDoc?.name ||
    (typeof product?.category === "object" && product?.category !== null
      ? product.category.slug || product.category.name
      : typeof product?.category === "string" && !/^[a-f0-9]{24}$/i.test(product.category)
        ? product.category
        : "");

  const rawSource = componentTypeRaw || categorySlugOrName || "";
  const normalized = normalizeSlug(rawSource);

  if (!normalized) {
    return { ...DEFAULT_CATEGORY };
  }

  const matched = CATEGORY_ALIASES[normalized];
  if (matched) {
    const label = matched.isSmartphone
      ? matched.label
      : String(productTypeDoc?.name || categoryDoc?.name || matched.label).trim().toLowerCase();
    return { ...matched, label };
  }

  return {
    code: normalized,
    label: String(productTypeDoc?.name || categoryDoc?.name || rawSource).trim().toLowerCase(),
    isSmartphone: false,
  };
};

const resolveComparisonCategory = (product1, product2, docs = {}) => {
  const cat1 = resolveProductCategory(product1, {
    categoryDoc: docs.categoryDoc1 || null,
    productTypeDoc: docs.productTypeDoc1 || null,
  });
  const cat2 = resolveProductCategory(product2, {
    categoryDoc: docs.categoryDoc2 || null,
    productTypeDoc: docs.productTypeDoc2 || null,
  });

  const sameCategory = cat1.code === cat2.code;
  const isSmartphone = sameCategory && cat1.isSmartphone;

  return {
    category: sameCategory ? cat1.code : "mixed",
    sameCategory,
    isSmartphone,
    expertLabel: sameCategory ? cat1.label : "thiết bị công nghệ",
    cat1,
    cat2,
  };
};

module.exports = {
  DEFAULT_CATEGORY,
  CATEGORY_ALIASES,
  normalizeSlug,
  resolveProductCategory,
  resolveComparisonCategory,
};

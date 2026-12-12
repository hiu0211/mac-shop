const crypto = require("crypto");
const { GoogleGenerativeAI } = require("@google/generative-ai");
require("dotenv").config();

const modelProduct = require("../models/products.model");
const modelCategory = require("../models/category.model");
const modelProductType = require("../models/productType.model");
const modelCompareCache = require("../models/compareCache.model");
const {
  NEED_DESCRIPTIONS,
  SMARTPHONE_CRITERIA,
  normalizeNeeds,
  calculateWeightedScores,
} = require("./compare/needsConfig");
const { ruleWinner, getSpecGroup } = require("./compare/specRules");
const { resolveComparisonCategory } = require("./compare/categoryConfig");

const formatSpecLabel = (key = "") =>
  String(key || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const toDisplayValue = (value) => {
  if (value == null) return "";
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item ?? "").trim())
      .filter(Boolean)
      .join(", ");
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }
  return String(value).trim();
};

const getEffectivePrice = (product) => {
  const price = Number(product?.price || 0);
  const discount = Number(product?.discount || 0);
  const priceDiscount = Number(product?.priceDiscount || 0);

  if (discount > 0 && discount <= 100) {
    return Math.round((price * (100 - discount)) / 100);
  }
  if (priceDiscount > 0 && priceDiscount < price) {
    return priceDiscount;
  }
  return price;
};

const isObjectIdLike = (val) => /^[a-fA-F0-9]{24}$/.test(String(val || "").trim());

const fetchCategorySafe = async (catVal) => {
  if (!catVal) return null;
  if (typeof catVal === "object" && (catVal.slug || catVal.name)) return catVal;
  if (!isObjectIdLike(catVal)) return null;
  try {
    return await modelCategory.findById(catVal);
  } catch {
    return null;
  }
};

const fetchProductTypeSafe = async (code) => {
  const normalized = String(code || "").trim().toLowerCase();
  if (!normalized) return null;
  try {
    return await modelProductType.findOne({ code: normalized });
  } catch {
    return null;
  }
};

const loadProductsAndCategory = async (productId1, productId2) => {
  const [product1, product2] = await Promise.all([
    modelProduct.findById(productId1),
    modelProduct.findById(productId2),
  ]);

  if (!product1 || !product2) {
    const err = new Error("Không tìm thấy một hoặc cả hai sản phẩm");
    err.statusCode = 404;
    throw err;
  }

  const [categoryDoc1, categoryDoc2, productTypeDoc1, productTypeDoc2] = await Promise.all([
    fetchCategorySafe(product1.category),
    fetchCategorySafe(product2.category),
    fetchProductTypeSafe(product1.componentType),
    fetchProductTypeSafe(product2.componentType),
  ]);

  const categoryInfo = resolveComparisonCategory(product1, product2, {
    categoryDoc1,
    categoryDoc2,
    productTypeDoc1,
    productTypeDoc2,
  });

  return { product1, product2, categoryInfo };
};

const buildMeta = (product1, product2, { categoryInfo, needs, budget }) => {
  const price1 = getEffectivePrice(product1);
  const price2 = getEffectivePrice(product2);
  const amount = Math.abs(price1 - price2);
  const cheaperProduct = price1 === price2 ? 0 : price1 < price2 ? 1 : 2;

  const overBudget =
    budget != null
      ? {
          product1: price1 > budget,
          product2: price2 > budget,
        }
      : null;

  return {
    category: categoryInfo.category,
    sameCategory: categoryInfo.sameCategory,
    needs,
    priceDiff: {
      amount,
      cheaperProduct,
    },
    overBudget,
  };
};

// Build danh sách spec kèm metadata đánh giá theo luật (needsAI phục vụ lọc key gửi AI)
const evaluateSpecComparison = (product1, product2) => {
  const specs1 = Array.isArray(product1?.specifications) ? product1.specifications : [];
  const specs2 = Array.isArray(product2?.specifications) ? product2.specifications : [];

  const map1 = new Map(
    specs1.map((s) => [
      String(s.key || "").trim().toLowerCase(),
      { label: s.label || formatSpecLabel(s.key), value: toDisplayValue(s.value) },
    ])
  );
  const map2 = new Map(
    specs2.map((s) => [
      String(s.key || "").trim().toLowerCase(),
      { label: s.label || formatSpecLabel(s.key), value: toDisplayValue(s.value) },
    ])
  );

  const allKeys = new Set([...map1.keys(), ...map2.keys()]);
  const evaluated = [];

  for (const key of allKeys) {
    if (!key || ["brand", "manufacturer"].includes(key)) continue;

    const entry1 = map1.get(key);
    const entry2 = map2.get(key);

    const label = entry1?.label || entry2?.label || formatSpecLabel(key);
    const value1 = entry1?.value || "—";
    const value2 = entry2?.value || "—";
    const group = getSpecGroup(key, label);
    const ruleResult = ruleWinner(key, value1, value2);

    evaluated.push({
      key,
      label,
      group,
      value1,
      value2,
      winner: ruleResult.winner,
      winnerBy: ruleResult.needsAI ? "none" : ruleResult.winnerBy,
      diff: ruleResult.diff || null,
      needsAI: ruleResult.needsAI,
    });
  }

  return evaluated;
};

const buildSpecComparison = (product1, product2) =>
  evaluateSpecComparison(product1, product2).map(({ needsAI, ...spec }) => spec);

const buildSpecsForPrompt = (product) => {
  const specifications = Array.isArray(product?.specifications) ? product.specifications : [];
  const brand = String(product?.brand || product?.manufacturer || "").trim();
  const brandLine = brand ? [`- Hãng: ${brand}`] : [];
  const entries = specifications
    .filter((s) => !["brand", "manufacturer"].includes(String(s.key || "").trim().toLowerCase()))
    .map((s) => [s.label || formatSpecLabel(s.key), toDisplayValue(s.value)])
    .filter(([label, value]) => label && value)
    .map(([label, value]) => `- ${label}: ${value}`);
  return [...brandLine, ...entries].join("\n") || "- Thông số kỹ thuật: Đang cập nhật";
};

const getGeminiModel = () => {
  const apiKey = process.env.API_KEY_GEMINI;
  if (!apiKey) {
    throw new Error("Thiếu biến môi trường API_KEY_GEMINI");
  }
  const genAI = new GoogleGenerativeAI(apiKey);
  return genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.2,
    },
  });
};

const buildPrompt = ({ product1, product2, categoryInfo, needs, budget, meta, aiSpecRows }) => {
  const price1 = getEffectivePrice(product1);
  const price2 = getEffectivePrice(product2);

  const needsSection =
    needs.length > 0
      ? `Nhu cầu ưu tiên của người dùng:\n${needs.map((n) => `- ${n}: ${NEED_DESCRIPTIONS[n]}`).join("\n")}`
      : `Nhu cầu ưu tiên của người dùng: Cân bằng tổng thể (không chọn nhu cầu cụ thể).`;

  const budgetSection =
    budget != null
      ? `Ngân sách tối đa: ${budget.toLocaleString("vi-VN")} VND. (${product1.name}: ${
          meta.overBudget?.product1 ? "Vượt ngân sách" : "Trong ngân sách"
        }; ${product2.name}: ${meta.overBudget?.product2 ? "Vượt ngân sách" : "Trong ngân sách"}).`
      : "Ngân sách: Không giới hạn cụ thể.";

  const categoryNote = !categoryInfo.sameCategory
    ? `\nLưu ý: Hai sản phẩm thuộc hai loại khác nhau (${categoryInfo.cat1.label} và ${categoryInfo.cat2.label}). Hãy so sánh giá trị sử dụng và mức độ phù hợp theo nhu cầu.\n`
    : "";

  const criteriaInstruction = categoryInfo.isSmartphone
    ? `    "categories": ${JSON.stringify(SMARTPHONE_CRITERIA)},`
    : `    "categories": ["4 đến 5 tiêu chí đánh giá phù hợp nhất với ${categoryInfo.expertLabel}"],`;

  const criteriaCountHint = categoryInfo.isSmartphone ? "5" : "4-5";

  const winnersBlock =
    aiSpecRows.length > 0
      ? `"winners": {\n    ${aiSpecRows.map((s) => `"${s.key}": 0`).join(",\n    ")}\n  }`
      : `"winners": {}`;

  const winnersInstructions =
    aiSpecRows.length > 0
      ? `\nTrong "winners", chỉ điền giá trị 1 (SP1 tốt hơn), 2 (SP2 tốt hơn), hoặc 0 (tương đương/không so được) cho các thông số sau:\n${aiSpecRows
          .map((s) => `- ${s.key} (${s.label}): SP1="${s.value1}" | SP2="${s.value2}"`)
          .join("\n")}`
      : `\nĐể "winners" là object rỗng {} vì các thông số định lượng đã được chấm tự động.`;

  return `Bạn là chuyên gia ${categoryInfo.expertLabel}. Hãy phân tích 2 sản phẩm sau và trả về JSON thuần.${categoryNote}
Yêu cầu BẮT BUỘC: Chỉ trả về JSON hợp lệ, không markdown, không text thừa.

${needsSection}
${budgetSection}

Sản phẩm 1: ${product1.name} — Giá: ${price1.toLocaleString("vi-VN")} VND
${buildSpecsForPrompt(product1)}

Sản phẩm 2: ${product2.name} — Giá: ${price2.toLocaleString("vi-VN")} VND
${buildSpecsForPrompt(product2)}

Cấu trúc JSON bắt buộc:
{
  "keyDifferences": [
    "Đúng 3 câu ngắn, mỗi câu nêu 1 điểm khác biệt lớn nhất kèm số liệu cụ thể từ thông số của 2 sản phẩm"
  ],
  "quickSummary": {
    "product1": { "name": "${product1.name}", "pros": ["3 ưu điểm sát với nhu cầu và ngân sách"], "cons": ["2 nhược điểm sát với nhu cầu và ngân sách"] },
    "product2": { "name": "${product2.name}", "pros": ["3 ưu điểm sát với nhu cầu và ngân sách"], "cons": ["2 nhược điểm sát với nhu cầu và ngân sách"] }
  },
  "scores": {
${criteriaInstruction}
    "product1Scores": [số từ 1 đến 10, đúng ${criteriaCountHint} phần tử],
    "product2Scores": [số từ 1 đến 10, đúng ${criteriaCountHint} phần tử],
    "reasons": ["1 câu ngắn giải thích cho từng tiêu chí, đúng ${criteriaCountHint} phần tử bằng độ dài categories"]
  },
  ${winnersBlock},
  "verdict": {
    "buyProduct1If": "1 câu ngắn gắn với nhu cầu và ngân sách",
    "buyProduct2If": "1 câu ngắn gắn với nhu cầu và ngân sách"
  }
}${winnersInstructions}`;
};

const validateScores = (rawScores, isSmartphone) => {
  if (!rawScores || typeof rawScores !== "object") {
    return null;
  }

  const { categories, product1Scores, product2Scores, reasons } = rawScores;
  if (
    !Array.isArray(categories) ||
    !Array.isArray(product1Scores) ||
    !Array.isArray(product2Scores) ||
    !Array.isArray(reasons)
  ) {
    return null;
  }

  const len = categories.length;
  if (len === 0 || product1Scores.length !== len || product2Scores.length !== len || reasons.length !== len) {
    return null;
  }

  if (isSmartphone && len !== SMARTPHONE_CRITERIA.length) {
    return null;
  }

  const clampScore = (val) => {
    if (val === null || val === undefined || val === "") return NaN;
    const num = Number(val);
    if (!Number.isFinite(num)) return NaN;
    return Math.min(10, Math.max(1, Math.round(num * 10) / 10));
  };

  const p1 = product1Scores.map(clampScore);
  const p2 = product2Scores.map(clampScore);
  if (p1.some(Number.isNaN) || p2.some(Number.isNaN)) {
    return null;
  }

  return {
    categories: isSmartphone
      ? [...SMARTPHONE_CRITERIA]
      : categories.map((c) => String(c ?? "").trim() || "Tiêu chí"),
    product1Scores: p1,
    product2Scores: p2,
    reasons: reasons.map((r) => String(r ?? "").trim()),
  };
};

const validateAIResponse = (aiData, { product1, product2, categoryInfo, aiOnlyKeys }) => {
  if (!aiData || typeof aiData !== "object" || Array.isArray(aiData)) {
    return null;
  }

  if (!aiData.quickSummary && !aiData.verdict && !aiData.scores) {
    return null;
  }

  const keyDifferences = Array.isArray(aiData.keyDifferences)
    ? aiData.keyDifferences
        .map((item) => String(item ?? "").trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];

  const normalizeSide = (side, fallbackName) => ({
    name: String(side?.name || fallbackName || "").trim(),
    pros: Array.isArray(side?.pros) ? side.pros.map((x) => String(x ?? "").trim()).filter(Boolean) : [],
    cons: Array.isArray(side?.cons) ? side.cons.map((x) => String(x ?? "").trim()).filter(Boolean) : [],
  });

  const quickSummary = {
    product1: normalizeSide(aiData.quickSummary?.product1, product1.name),
    product2: normalizeSide(aiData.quickSummary?.product2, product2.name),
  };

  const scores = validateScores(aiData.scores, categoryInfo.isSmartphone);

  const rawWinners = aiData.winners && typeof aiData.winners === "object" ? aiData.winners : {};
  const winners = {};
  for (const key of aiOnlyKeys) {
    const val = Number(rawWinners[key]);
    winners[key] = val === 1 || val === 2 ? val : 0;
  }

  const verdict = {
    buyProduct1If: String(aiData.verdict?.buyProduct1If || "").trim(),
    buyProduct2If: String(aiData.verdict?.buyProduct2If || "").trim(),
  };

  return {
    keyDifferences,
    quickSummary,
    scores,
    winners,
    verdict,
  };
};

const mergeWinnersIntoSpecs = (evaluatedSpecs, aiWinners = {}) =>
  evaluatedSpecs.map(({ needsAI, ...spec }) => {
    if (!needsAI) {
      return spec;
    }
    const raw = Number(aiWinners[spec.key]);
    const winner = raw === 1 || raw === 2 ? raw : 0;
    return {
      ...spec,
      winner,
      winnerBy: "ai",
    };
  });

const buildSuccessResponse = ({ meta, evaluatedSpecs, validatedAI, categoryInfo, normalizedNeeds }) => {
  const mergedSpecs = mergeWinnersIntoSpecs(evaluatedSpecs, validatedAI.winners);
  const weighted =
    categoryInfo.isSmartphone && validatedAI.scores
      ? calculateWeightedScores(validatedAI.scores, normalizedNeeds)
      : null;

  return {
    aiStatus: "ok",
    meta,
    keyDifferences: validatedAI.keyDifferences,
    quickSummary: validatedAI.quickSummary,
    scores: validatedAI.scores,
    weighted,
    specComparison: mergedSpecs,
    verdict: validatedAI.verdict,
  };
};

const buildFailedAIResponse = (meta, evaluatedSpecs) => ({
  aiStatus: "failed",
  meta,
  keyDifferences: null,
  quickSummary: null,
  scores: null,
  weighted: null,
  specComparison: evaluatedSpecs.map(({ needsAI, ...spec }) => ({
    ...spec,
    winner: needsAI ? 0 : spec.winner,
    winnerBy: needsAI ? "none" : spec.winnerBy,
  })),
  verdict: null,
});

const buildCacheKey = ({ productId1, productId2, product1, product2, needs = [], budget = null }) => {
  const sortedNeeds = [...normalizeNeeds(needs)].sort();
  const updatedAt1 = product1?.updatedAt ? new Date(product1.updatedAt).toISOString() : "";
  const updatedAt2 = product2?.updatedAt ? new Date(product2.updatedAt).toISOString() : "";

  const payload = JSON.stringify({
    productId1: String(product1?._id || productId1),
    productId2: String(product2?._id || productId2),
    needs: sortedNeeds,
    budget: budget ?? null,
    updatedAt1,
    updatedAt2,
  });

  return crypto.createHash("sha256").update(payload).digest("hex");
};

const readCompareCacheSafe = async (cacheKey) => {
  try {
    if (typeof modelCompareCache?.findOne !== "function") return null;
    const cached = await modelCompareCache.findOne({ cacheKey });
    return cached?.aiResult || null;
  } catch (err) {
    console.warn("[CompareCache] Read error:", err?.message || err);
    return null;
  }
};

const writeCompareCacheSafe = async (cacheKey, aiResult) => {
  try {
    if (typeof modelCompareCache?.findOneAndUpdate !== "function") return;
    await modelCompareCache.findOneAndUpdate(
      { cacheKey },
      { $set: { cacheKey, aiResult, createdAt: new Date() } },
      { upsert: true }
    );
  } catch (err) {
    console.warn("[CompareCache] Write error:", err?.message || err);
  }
};

async function getCompareSpecs(productId1, productId2, { needs = [], budget = null } = {}) {
  const normalizedNeeds = normalizeNeeds(needs);
  const { product1, product2, categoryInfo } = await loadProductsAndCategory(productId1, productId2);
  const meta = buildMeta(product1, product2, { categoryInfo, needs: normalizedNeeds, budget });
  const specComparison = buildSpecComparison(product1, product2);

  return {
    meta,
    specComparison,
  };
}

async function compareProducts(productId1, productId2, { needs = [], budget = null } = {}) {
  const normalizedNeeds = normalizeNeeds(needs);
  const { product1, product2, categoryInfo } = await loadProductsAndCategory(productId1, productId2);
  const meta = buildMeta(product1, product2, { categoryInfo, needs: normalizedNeeds, budget });
  const evaluatedSpecs = evaluateSpecComparison(product1, product2);

  const aiSpecRows = evaluatedSpecs.filter((s) => s.needsAI);
  const aiOnlyKeys = new Set(aiSpecRows.map((s) => s.key));

  const cacheKey = buildCacheKey({
    productId1,
    productId2,
    product1,
    product2,
    needs: normalizedNeeds,
    budget,
  });

  const cachedAI = await readCompareCacheSafe(cacheKey);
  if (cachedAI) {
    const validatedCached = validateAIResponse(cachedAI, {
      product1,
      product2,
      categoryInfo,
      aiOnlyKeys,
    });

    if (validatedCached) {
      console.log(`[CompareCache] HIT: ${cacheKey}`);
      return buildSuccessResponse({
        meta,
        evaluatedSpecs,
        validatedAI: validatedCached,
        categoryInfo,
        normalizedNeeds,
      });
    }
  }

  console.log(`[CompareCache] MISS: ${cacheKey}`);

  try {
    const prompt = buildPrompt({
      product1,
      product2,
      categoryInfo,
      needs: normalizedNeeds,
      budget,
      meta,
      aiSpecRows,
    });

    const model = getGeminiModel();
    const result = await model.generateContent(prompt);
    const rawText = result?.response?.text ? result.response.text() : "";
    const jsonStr = String(rawText)
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    const parsed = JSON.parse(jsonStr);
    const validatedAI = validateAIResponse(parsed, {
      product1,
      product2,
      categoryInfo,
      aiOnlyKeys,
    });

    if (!validatedAI) {
      console.error("AI trả về cấu trúc JSON không hợp lệ");
      return buildFailedAIResponse(meta, evaluatedSpecs);
    }

    await writeCompareCacheSafe(cacheKey, validatedAI);

    return buildSuccessResponse({
      meta,
      evaluatedSpecs,
      validatedAI,
      categoryInfo,
      normalizedNeeds,
    });
  } catch (error) {
    console.error("Lỗi khi gọi hoặc parse Gemini AI:", error?.message || error);
    return buildFailedAIResponse(meta, evaluatedSpecs);
  }
}

module.exports = {
  compareProducts,
  getCompareSpecs,
  buildSpecComparison,
  buildSpecsForPrompt,
  buildMeta,
  buildCacheKey,
  getEffectivePrice,
  validateScores,
  validateAIResponse,
};

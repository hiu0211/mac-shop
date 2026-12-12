const NEEDS = ["gaming", "camera", "battery", "work", "budget", "display"];

const NEED_DESCRIPTIONS = {
  gaming: "Chơi game (ưu tiên chipset, GPU, tần số quét màn hình, tản nhiệt, pin)",
  camera: "Chụp ảnh / quay video (ưu tiên chất lượng camera sau/trước, OIS, zoom, quay phim)",
  battery: "Pin trâu (ưu tiên dung lượng pin lớn, thời lượng sử dụng dài, sạc nhanh)",
  work: "Học tập / văn phòng (ưu tiên ổn định, pin bền, màn hình rõ nét, giá hợp lý)",
  budget: "Tiết kiệm (ưu tiên hiệu năng/giá tốt, đáng tiền nhất trong tầm giá)",
  display: "Màn hình đẹp (ưu tiên tấm nền, độ phân giải, độ sáng, tần số quét)",
};

const SMARTPHONE_CRITERIA = ["Hiệu năng", "Camera", "Pin", "Màn hình", "Giá trị"];

// Trọng số theo thứ tự SMARTPHONE_CRITERIA: [Hiệu năng, Camera, Pin, Màn hình, Giá trị]
const WEIGHTS = {
  gaming: [0.45, 0.05, 0.2, 0.2, 0.1],
  camera: [0.15, 0.5, 0.1, 0.2, 0.05],
  battery: [0.15, 0.1, 0.5, 0.1, 0.15],
  work: [0.25, 0.05, 0.3, 0.2, 0.2],
  budget: [0.15, 0.05, 0.2, 0.1, 0.5],
  display: [0.15, 0.1, 0.15, 0.5, 0.1],
  balanced: [0.2, 0.2, 0.2, 0.2, 0.2],
};

const normalizeNeeds = (rawNeeds) => {
  if (!Array.isArray(rawNeeds)) {
    return [];
  }

  const seen = new Set();
  const result = [];

  for (const item of rawNeeds) {
    const normalized = String(item ?? "").trim().toLowerCase();
    if (!NEEDS.includes(normalized) || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
    if (result.length >= 3) {
      break;
    }
  }

  return result;
};

const getCombinedWeights = (needs = []) => {
  const validNeeds = normalizeNeeds(needs);
  if (validNeeds.length === 0) {
    return [...WEIGHTS.balanced];
  }

  return SMARTPHONE_CRITERIA.map((_, idx) => {
    const sum = validNeeds.reduce((acc, need) => acc + WEIGHTS[need][idx], 0);
    return sum / validNeeds.length;
  });
};

const roundToOneDecimal = (num) => Math.round((num + Number.EPSILON) * 10) / 10;

const calculateWeightedScores = (scores, needs = []) => {
  if (!scores || typeof scores !== "object") {
    return null;
  }

  const { categories, product1Scores, product2Scores } = scores;
  if (
    !Array.isArray(categories) ||
    !Array.isArray(product1Scores) ||
    !Array.isArray(product2Scores) ||
    categories.length !== SMARTPHONE_CRITERIA.length ||
    product1Scores.length !== SMARTPHONE_CRITERIA.length ||
    product2Scores.length !== SMARTPHONE_CRITERIA.length
  ) {
    return null;
  }

  const p1Nums = product1Scores.map(Number);
  const p2Nums = product2Scores.map(Number);
  if (p1Nums.some((n) => !Number.isFinite(n)) || p2Nums.some((n) => !Number.isFinite(n))) {
    return null;
  }

  const weights = getCombinedWeights(needs);
  const raw1 = p1Nums.reduce((sum, val, idx) => sum + val * weights[idx], 0);
  const raw2 = p2Nums.reduce((sum, val, idx) => sum + val * weights[idx], 0);

  const product1 = roundToOneDecimal(raw1);
  const product2 = roundToOneDecimal(raw2);
  const diff = roundToOneDecimal(product1 - product2);

  let recommendation = 0;
  if (diff >= 0.5) {
    recommendation = 1;
  } else if (diff <= -0.5) {
    recommendation = 2;
  }

  const normalizedNeeds = normalizeNeeds(needs);
  return {
    product1,
    product2,
    recommendation,
    needsApplied: normalizedNeeds.length > 0 ? normalizedNeeds : ["balanced"],
  };
};

module.exports = {
  NEEDS,
  NEED_DESCRIPTIONS,
  SMARTPHONE_CRITERIA,
  WEIGHTS,
  normalizeNeeds,
  getCombinedWeights,
  calculateWeightedScores,
};

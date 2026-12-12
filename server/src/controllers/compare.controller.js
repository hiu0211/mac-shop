const mongoose = require("mongoose");
const { compareProducts, getCompareSpecs } = require("../utils/AICompareProduct");
const { normalizeNeeds } = require("../utils/compare/needsConfig");

const isValidObjectId = (id) => {
  if (!id || typeof id !== "string") return false;
  const trimmed = id.trim();
  return /^[a-fA-F0-9]{24}$/.test(trimmed) && mongoose.Types.ObjectId.isValid(trimmed);
};

const validateCompareInput = (body = {}) => {
  const rawId1 = body?.productId1;
  const rawId2 = body?.productId2;
  const productId1 = typeof rawId1 === "string" ? rawId1.trim() : String(rawId1 || "").trim();
  const productId2 = typeof rawId2 === "string" ? rawId2.trim() : String(rawId2 || "").trim();

  if (!isValidObjectId(productId1) || !isValidObjectId(productId2)) {
    return { error: "productId1 và productId2 phải là ObjectId hợp lệ" };
  }

  if (productId1 === productId2) {
    return { error: "Hai sản phẩm so sánh phải khác nhau" };
  }

  let needs = [];
  if (body?.needs !== undefined && body?.needs !== null) {
    if (!Array.isArray(body.needs)) {
      return { error: "needs phải là một mảng" };
    }
    needs = normalizeNeeds(body.needs);
  }

  let budget = null;
  if (body?.budget !== undefined && body?.budget !== null && body?.budget !== "") {
    const parsedBudget = Number(body.budget);
    if (!Number.isInteger(parsedBudget) || parsedBudget <= 0) {
      return { error: "budget phải là số nguyên dương (VND)" };
    }
    budget = parsedBudget;
  }

  return { productId1, productId2, needs, budget };
};

class CompareController {
  async compare(req, res) {
    const validated = validateCompareInput(req.body);
    if (validated.error) {
      return res.status(400).json({ message: validated.error });
    }

    const { productId1, productId2, needs, budget } = validated;
    const data = await compareProducts(productId1, productId2, { needs, budget });
    return res.status(200).json(data);
  }

  async getSpecs(req, res) {
    const validated = validateCompareInput(req.body);
    if (validated.error) {
      return res.status(400).json({ message: validated.error });
    }

    const { productId1, productId2, needs, budget } = validated;
    const data = await getCompareSpecs(productId1, productId2, { needs, budget });
    return res.status(200).json(data);
  }
}

module.exports = new CompareController();
module.exports.validateCompareInput = validateCompareInput;
module.exports.isValidObjectId = isValidObjectId;

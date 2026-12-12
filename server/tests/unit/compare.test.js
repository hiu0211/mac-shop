const {
  NEEDS,
  WEIGHTS,
  normalizeNeeds,
  getCombinedWeights,
  calculateWeightedScores,
} = require("../../src/utils/compare/needsConfig");
const {
  parseNum,
  ruleWinner,
  getSpecGroup,
} = require("../../src/utils/compare/specRules");
const {
  resolveComparisonCategory,
} = require("../../src/utils/compare/categoryConfig");

jest.mock("../../src/models/products.model");
jest.mock("../../src/models/category.model");
jest.mock("../../src/models/productType.model");
jest.mock("../../src/models/compareCache.model");

const mockGenerateContent = jest.fn();
jest.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: jest.fn().mockImplementation(() => ({
      generateContent: mockGenerateContent,
    })),
  })),
}));

const modelProduct = require("../../src/models/products.model");
const modelCategory = require("../../src/models/category.model");
const modelProductType = require("../../src/models/productType.model");
const modelCompareCache = require("../../src/models/compareCache.model");
const {
  compareProducts,
  getCompareSpecs,
  buildCacheKey,
  validateScores,
} = require("../../src/utils/AICompareProduct");
const compareController = require("../../src/controllers/compare.controller");
const { validateCompareInput } = compareController;
const { createCompareLimiter } = require("../../src/middlewares/compareRateLimiter.middleware");

const ID1 = "65f000000000000000000001";
const ID2 = "65f000000000000000000002";

const makePhone1 = (overrides = {}) => ({
  _id: ID1,
  name: "Phone Alpha",
  brand: "Apple",
  price: 20000000,
  discount: 0,
  priceDiscount: 0,
  componentType: "dien-thoai",
  category: "6a075d1a49adabd48b538fd1",
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  specifications: [
    { key: "ram", label: "RAM", value: "8GB" },
    { key: "bo_nho_trong", label: "Bộ nhớ trong", value: "256 GB" },
    { key: "pin", label: "Pin", value: "5.000 mAh" },
    { key: "chipset", label: "Chipset", value: "Snapdragon 8 Gen 3" },
    { key: "tinh_nang_man_hinh", label: "Tính năng màn hình", value: "AMOLED 120Hz" },
    { key: "cong_nghe_nfc", label: "NFC", value: "Có" },
  ],
  ...overrides,
});

const makePhone2 = (overrides = {}) => ({
  _id: ID2,
  name: "Phone Beta",
  brand: "Samsung",
  price: 16000000,
  discount: 0,
  priceDiscount: 0,
  componentType: "dien-thoai",
  category: "6a075d1a49adabd48b538fd1",
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  specifications: [
    { key: "ram", label: "RAM", value: "12 GB" },
    { key: "bo_nho_trong", label: "Bộ nhớ trong", value: "1TB" },
    { key: "pin", label: "Pin", value: "4.8Ah" },
    { key: "chipset", label: "Chipset", value: "Apple A19 Pro" },
    { key: "cong_nghe_nfc", label: "NFC", value: "Có" },
  ],
  ...overrides,
});

describe("Unit Test: Product Comparison Upgrade", () => {
  const originalGeminiKey = process.env.API_KEY_GEMINI;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.API_KEY_GEMINI = "test-gemini-key";
    modelCategory.findById.mockResolvedValue({ _id: "6a075d1a49adabd48b538fd1", name: "Điện thoại", slug: "ien-thoai" });
    modelProductType.findOne.mockResolvedValue({ code: "dien-thoai", name: "Điện thoại" });
    modelCompareCache.findOne.mockResolvedValue(null);
    modelCompareCache.findOneAndUpdate.mockResolvedValue({});
  });

  afterAll(() => {
    process.env.API_KEY_GEMINI = originalGeminiKey;
  });

  describe("1. parseNum (B5 & B9)", () => {
    test("parseNum xử lý đầy đủ các case bắt buộc", () => {
      expect(parseNum("8GB")).toBe(8);
      expect(parseNum("12 GB")).toBe(12);
      expect(parseNum("1TB")).toBe(1024);
      expect(parseNum("5.000 mAh")).toBe(5000);
      expect(parseNum("4.8Ah")).toBe(4800);
      expect(parseNum("6,7 inch")).toBe(6.7);
      expect(parseNum("120Hz")).toBe(120);
      expect(parseNum("—")).toBeNull();
    });

    test("parseNum phân biệt số nghìn VN và số thập phân", () => {
      expect(parseNum("1.299.000 VND")).toBe(1299000);
      expect(parseNum("4.8")).toBe(4.8);
      expect(parseNum("6,75")).toBe(6.75);
      expect(parseNum("")).toBeNull();
      expect(parseNum(null)).toBeNull();
      expect(parseNum("N/A")).toBeNull();
      expect(parseNum("OLED LTPO")).toBeNull();
    });
  });

  describe("2. ruleWinner & getSpecGroup (B5)", () => {
    test("So sánh higher-is-better: RAM 8GB vs 12 GB -> winner 2 (+4 GB)", () => {
      expect(ruleWinner("ram", "8GB", "12 GB")).toEqual({
        winner: 2,
        winnerBy: "rule",
        diff: "+4 GB",
        needsAI: false,
      });
    });

    test("Chuẩn hóa đơn vị TB -> GB và Ah -> mAh khi so sánh", () => {
      expect(ruleWinner("bo_nho_trong", "256 GB", "1TB")).toEqual({
        winner: 2,
        winnerBy: "rule",
        diff: "+768 GB",
        needsAI: false,
      });

      expect(ruleWinner("pin", "5.000 mAh", "4.8Ah")).toEqual({
        winner: 1,
        winnerBy: "rule",
        diff: "+200 mAh",
        needsAI: false,
      });
    });

    test("So sánh lower-is-better: trọng lượng 180 g vs 205 g -> winner 1 (-25 g)", () => {
      expect(ruleWinner("trong_luong", "180 g", "205 g")).toEqual({
        winner: 1,
        winnerBy: "rule",
        diff: "-25 g",
        needsAI: false,
      });
    });

    test("So sánh độ phân giải màn hình theo tổng số pixel W x H", () => {
      const res = ruleWinner("do_phan_giai_man_hinh", "1220 x 2656 pixels", "2622 x 1206 pixels");
      expect(res.winner).toBe(1);
      expect(res.winnerBy).toBe("rule");
      expect(res.needsAI).toBe(false);
    });

    test('Một bên là "—" hoặc rỗng -> winner = 0, AI không được chọn', () => {
      expect(ruleWinner("ram", "8GB", "—")).toEqual({
        winner: 0,
        winnerBy: "none",
        diff: null,
        needsAI: false,
      });
      expect(ruleWinner("chipset", "", "Apple A19 Pro")).toEqual({
        winner: 0,
        winnerBy: "none",
        diff: null,
        needsAI: false,
      });
    });

    test("Thông số bằng nhau -> winner = 0, không cần AI", () => {
      expect(ruleWinner("pin", "5.000 mAh", "5000 mAh")).toEqual({
        winner: 0,
        winnerBy: "rule",
        diff: null,
        needsAI: false,
      });
      expect(ruleWinner("cong_nghe_nfc", "Có", "Có")).toEqual({
        winner: 0,
        winnerBy: "none",
        diff: null,
        needsAI: false,
      });
    });

    test('Thông số dạng chữ như "Snapdragon 8 Gen 3" không có luật -> để AI quyết', () => {
      expect(ruleWinner("chipset", "Snapdragon 8 Gen 3", "Chip A19 Pro")).toEqual({
        winner: 0,
        winnerBy: "ai",
        diff: null,
        needsAI: true,
      });
    });

    test("Phân nhóm thông số theo regex GROUPS", () => {
      expect(getSpecGroup("chipset", "Chipset")).toBe("Hiệu năng");
      expect(getSpecGroup("bo_nho_trong", "Bộ nhớ trong")).toBe("Hiệu năng");
      expect(getSpecGroup("kich_thuoc_man_hinh", "Kích thước màn hình")).toBe("Màn hình");
      expect(getSpecGroup("camera_sau", "Camera sau")).toBe("Camera");
      expect(getSpecGroup("pin", "Pin")).toBe("Pin & sạc");
      expect(getSpecGroup("trong_luong", "Trọng lượng")).toBe("Thiết kế");
      expect(getSpecGroup("cong_nghe_nfc", "NFC")).toBe("Kết nối");
      expect(getSpecGroup("he_dieu_hanh", "Hệ điều hành")).toBe("Khác");
    });
  });

  describe("3. Weighted scoring & needsConfig (B4)", () => {
    test("Mỗi hàng trọng số trong WEIGHTS có tổng bằng 1", () => {
      for (const key of [...NEEDS, "balanced"]) {
        const sum = WEIGHTS[key].reduce((a, b) => a + b, 0);
        expect(sum).toBeCloseTo(1, 5);
      }
    });

    test("normalizeNeeds lọc whitelist, bỏ trùng và giới hạn tối đa 3", () => {
      expect(normalizeNeeds(["gaming", "INVALID", "GAMING", "camera", "battery", "display"])).toEqual([
        "gaming",
        "camera",
        "battery",
      ]);
      expect(normalizeNeeds(undefined)).toEqual([]);
    });

    test("Chọn gaming ra điểm weighted khác chọn camera với cùng điểm tiêu chí", () => {
      const scores = {
        categories: ["Hiệu năng", "Camera", "Pin", "Màn hình", "Giá trị"],
        product1Scores: [9.5, 6.0, 8.0, 8.0, 7.0],
        product2Scores: [6.5, 9.5, 7.0, 8.0, 8.0],
        reasons: ["r1", "r2", "r3", "r4", "r5"],
      };

      const gamingWeighted = calculateWeightedScores(scores, ["gaming"]);
      const cameraWeighted = calculateWeightedScores(scores, ["camera"]);

      expect(gamingWeighted.product1).toBeGreaterThan(gamingWeighted.product2);
      expect(gamingWeighted.recommendation).toBe(1);

      expect(cameraWeighted.product2).toBeGreaterThan(cameraWeighted.product1);
      expect(cameraWeighted.recommendation).toBe(2);
      expect(gamingWeighted.product1).not.toBe(cameraWeighted.product1);
    });

    test("Chênh < 0.5 thì recommendation = 0; chênh >= 0.5 thì recommendation = 1 hoặc 2", () => {
      const closeScores = {
        categories: ["Hiệu năng", "Camera", "Pin", "Màn hình", "Giá trị"],
        product1Scores: [8.2, 8.2, 8.2, 8.2, 8.2],
        product2Scores: [7.8, 7.8, 7.8, 7.8, 7.8],
        reasons: ["a", "b", "c", "d", "e"],
      };
      expect(calculateWeightedScores(closeScores, []).recommendation).toBe(0);

      const gapScores = {
        categories: ["Hiệu năng", "Camera", "Pin", "Màn hình", "Giá trị"],
        product1Scores: [8.2, 8.2, 8.2, 8.2, 8.2],
        product2Scores: [7.7, 7.7, 7.7, 7.7, 7.7],
        reasons: ["a", "b", "c", "d", "e"],
      };
      expect(calculateWeightedScores(gapScores, []).recommendation).toBe(1);
    });

    test("Trung bình cộng trọng số khi chọn nhiều nhu cầu", () => {
      const combined = getCombinedWeights(["gaming", "camera"]);
      expect(combined[0]).toBeCloseTo((0.45 + 0.15) / 2, 5);
      expect(combined[1]).toBeCloseTo((0.05 + 0.5) / 2, 5);
    });
  });

  describe("4. Validate body (B1)", () => {
    test("Validate productId hợp lệ, không trùng nhau, budget dương, needs chuẩn hóa", () => {
      expect(validateCompareInput({ productId1: "bad", productId2: ID2 }).error).toBeTruthy();
      expect(validateCompareInput({ productId1: ID1, productId2: ID1 }).error).toBeTruthy();
      expect(validateCompareInput({ productId1: ID1, productId2: ID2, budget: -1000 }).error).toBeTruthy();
      expect(validateCompareInput({ productId1: ID1, productId2: ID2, budget: 0 }).error).toBeTruthy();
      expect(validateCompareInput({ productId1: ID1, productId2: ID2, needs: "gaming" }).error).toBeTruthy();

      expect(
        validateCompareInput({
          productId1: ID1,
          productId2: ID2,
          needs: ["gaming", "unknown", "gaming", "camera"],
          budget: 15000000,
        })
      ).toEqual({
        productId1: ID1,
        productId2: ID2,
        needs: ["gaming", "camera"],
        budget: 15000000,
      });
    });
  });

  describe("5. Category config & scores validation (B3 & B6)", () => {
    test("Phân loại smartphone, loại khác và khác loại giữa 2 sản phẩm", () => {
      const samePhone = resolveComparisonCategory(makePhone1(), makePhone2());
      expect(samePhone.sameCategory).toBe(true);
      expect(samePhone.isSmartphone).toBe(true);
      expect(samePhone.category).toBe("smartphone");

      const sameHeadphone = resolveComparisonCategory(
        { componentType: "tai-nghe" },
        { componentType: "tai-nghe" }
      );
      expect(sameHeadphone.sameCategory).toBe(true);
      expect(sameHeadphone.isSmartphone).toBe(false);
      expect(sameHeadphone.category).toBe("tai-nghe");

      const mixed = resolveComparisonCategory(makePhone1(), { componentType: "tai-nghe" });
      expect(mixed.sameCategory).toBe(false);
      expect(mixed.isSmartphone).toBe(false);
    });

    test("validateScores ép điểm về [1, 10] và trả null nếu sai độ dài", () => {
      const clamped = validateScores(
        {
          categories: ["Hiệu năng", "Camera", "Pin", "Màn hình", "Giá trị"],
          product1Scores: [12, 0, 8.5, 9, 7],
          product2Scores: [7, 8, -2, 8, 8],
          reasons: ["1", "2", "3", "4", "5"],
        },
        true
      );
      expect(clamped.product1Scores).toEqual([10, 1, 8.5, 9, 7]);
      expect(clamped.product2Scores).toEqual([7, 8, 1, 8, 8]);

      const mismatched = validateScores(
        {
          categories: ["Hiệu năng", "Camera", "Pin", "Màn hình", "Giá trị"],
          product1Scores: [8, 8],
          product2Scores: [8, 8, 8, 8, 8],
          reasons: ["1", "2", "3", "4", "5"],
        },
        true
      );
      expect(mismatched).toBeNull();
    });
  });

  describe("6. Integration: /specs, Gemini AI, Cache, Error Fallback & Rate Limit (B1/B6/B7/B8)", () => {
    test("getCompareSpecs trả về meta và specComparison mà không gọi Gemini", async () => {
      modelProduct.findById.mockResolvedValueOnce(makePhone1()).mockResolvedValueOnce(makePhone2());

      const res = await getCompareSpecs(ID1, ID2, { needs: ["gaming"], budget: 18000000 });
      expect(mockGenerateContent).not.toHaveBeenCalled();
      expect(res.meta).toEqual({
        category: "smartphone",
        sameCategory: true,
        needs: ["gaming"],
        priceDiff: { amount: 4000000, cheaperProduct: 2 },
        overBudget: { product1: true, product2: false },
      });

      const ramRow = res.specComparison.find((r) => r.key === "ram");
      expect(ramRow).toMatchObject({ winner: 2, winnerBy: "rule", diff: "+4 GB" });

      const missingRow = res.specComparison.find((r) => r.key === "tinh_nang_man_hinh");
      expect(missingRow.winner).toBe(0);
    });

    test("compareProducts gọi Gemini, bảo vệ rule winners, tính weighted và lưu cache; lần 2 hit cache không gọi Gemini", async () => {
      const p1 = makePhone1();
      const p2 = makePhone2();
      modelProduct.findById.mockImplementation((id) => Promise.resolve(id === ID1 ? p1 : p2));

      const geminiPayload = {
        keyDifferences: ["Khác biệt 1", "Khác biệt 2", "Khác biệt 3"],
        quickSummary: {
          product1: { name: "Phone Alpha", pros: ["Ưu 1"], cons: ["Nhược 1"] },
          product2: { name: "Phone Beta", pros: ["Ưu 2"], cons: ["Nhược 2"] },
        },
        scores: {
          categories: ["Hiệu năng", "Camera", "Pin", "Màn hình", "Giá trị"],
          product1Scores: [8, 8, 9, 8, 7],
          product2Scores: [9, 7, 8, 8, 9],
          reasons: ["r1", "r2", "r3", "r4", "r5"],
        },
        winners: {
          ram: 1, // Cố tình trả sai cho key đã có luật -> phải bị bỏ qua!
          tinh_nang_man_hinh: 1, // Có bên "—" -> phải giữ 0!
          chipset: 2, // Hợp lệ cho AI
        },
        verdict: {
          buyProduct1If: "Mua Alpha nếu thích pin 5000 mAh",
          buyProduct2If: "Mua Beta nếu cần RAM 12GB",
        },
      };

      mockGenerateContent.mockResolvedValue({
        response: { text: () => "```json\n" + JSON.stringify(geminiPayload) + "\n```" },
      });

      const res1 = await compareProducts(ID1, ID2, { needs: ["gaming"], budget: 18000000 });
      expect(res1.aiStatus).toBe("ok");
      expect(mockGenerateContent).toHaveBeenCalledTimes(1);
      expect(modelCompareCache.findOneAndUpdate).toHaveBeenCalledTimes(1);

      // Rule thắng không bị AI ghi đè
      expect(res1.specComparison.find((s) => s.key === "ram").winner).toBe(2);
      expect(res1.specComparison.find((s) => s.key === "tinh_nang_man_hinh").winner).toBe(0);
      expect(res1.specComparison.find((s) => s.key === "chipset")).toMatchObject({ winner: 2, winnerBy: "ai" });
      expect(res1.weighted.needsApplied).toEqual(["gaming"]);

      // Lần 2: giả lập cache HIT
      const savedAiResult = modelCompareCache.findOneAndUpdate.mock.calls[0][1].$set.aiResult;
      modelCompareCache.findOne.mockResolvedValueOnce({ aiResult: savedAiResult });

      const res2 = await compareProducts(ID1, ID2, { needs: ["gaming"], budget: 18000000 });
      expect(res2.aiStatus).toBe("ok");
      expect(mockGenerateContent).toHaveBeenCalledTimes(1); // Không gọi lại Gemini!

      // Đổi updatedAt -> cacheKey khác
      const keyBefore = buildCacheKey({ productId1: ID1, productId2: ID2, product1: p1, product2: p2, needs: ["gaming"], budget: 18000000 });
      const keyAfter = buildCacheKey({
        productId1: ID1,
        productId2: ID2,
        product1: { ...p1, updatedAt: new Date("2026-02-01T00:00:00.000Z") },
        product2: p2,
        needs: ["gaming"],
        budget: 18000000,
      });
      expect(keyBefore).not.toBe(keyAfter);
    });

    test('Lỗi Gemini hoặc sai API key trả aiStatus="failed", không crash, không cache, không trả rawText', async () => {
      modelProduct.findById.mockResolvedValueOnce(makePhone1()).mockResolvedValueOnce(makePhone2());
      process.env.API_KEY_GEMINI = "";

      const res = await compareProducts(ID1, ID2);
      expect(res.aiStatus).toBe("failed");
      expect(res.keyDifferences).toBeNull();
      expect(res.quickSummary).toBeNull();
      expect(res.scores).toBeNull();
      expect(res.verdict).toBeNull();
      expect(res.weighted).toBeNull();
      expect(res.rawText).toBeUndefined();
      expect(res.specComparison.find((s) => s.key === "ram").winner).toBe(2);
      expect(modelCompareCache.findOneAndUpdate).not.toHaveBeenCalled();
    });

    test("Sản phẩm không thuộc smartphone hoặc khác loại thì weighted = null", async () => {
      modelCategory.findById.mockResolvedValue({ _id: "cat2", name: "Phụ kiện", slug: "phu-kien" });
      modelProductType.findOne.mockResolvedValue({ code: "tai-nghe", name: "Tai nghe" });
      modelProduct.findById
        .mockResolvedValueOnce(makePhone1({ componentType: "tai-nghe", category: "cat2" }))
        .mockResolvedValueOnce(makePhone2({ componentType: "tai-nghe", category: "cat2" }));

      mockGenerateContent.mockResolvedValue({
        response: {
          text: () =>
            JSON.stringify({
              keyDifferences: ["1", "2", "3"],
              quickSummary: {
                product1: { name: "A", pros: ["p"], cons: ["c"] },
                product2: { name: "B", pros: ["p"], cons: ["c"] },
              },
              scores: {
                categories: ["Âm thanh", "Chống ồn", "Pin", "Giá trị"],
                product1Scores: [8, 8, 7, 8],
                product2Scores: [7, 9, 8, 7],
                reasons: ["r1", "r2", "r3", "r4"],
              },
              winners: {},
              verdict: { buyProduct1If: "A", buyProduct2If: "B" },
            }),
        },
      });

      const res = await compareProducts(ID1, ID2, { needs: ["gaming"] });
      expect(res.aiStatus).toBe("ok");
      expect(res.scores.categories).toHaveLength(4);
      expect(res.weighted).toBeNull();
    });

    test("Controller trả 400 cho id sai/trùng và 404 khi thiếu sản phẩm", async () => {
      const makeRes = () => {
        const res = {};
        res.status = jest.fn().mockReturnValue(res);
        res.json = jest.fn().mockReturnValue(res);
        return res;
      };

      const res400 = makeRes();
      await compareController.compare({ body: { productId1: "invalid", productId2: ID2 } }, res400);
      expect(res400.status).toHaveBeenCalledWith(400);
      expect(res400.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.any(String) }));

      modelProduct.findById.mockResolvedValueOnce(makePhone1()).mockResolvedValueOnce(null);
      await expect(compareController.compare({ body: { productId1: ID1, productId2: ID2 } }, makeRes())).rejects.toMatchObject({
        statusCode: 404,
      });
    });

    test("Rate limiter chặn request thứ 11 trong 1 phút với mã 429 { message }", async () => {
      const limiter = createCompareLimiter();
      const invokeLimiter = () =>
        new Promise((resolve) => {
          const req = {
            ip: "127.0.0.1",
            headers: {},
            app: { get: () => false },
          };
          const res = {
            statusCode: 200,
            headers: {},
            setHeader(k, v) {
              this.headers[k] = v;
            },
            getHeader(k) {
              return this.headers[k];
            },
            status(code) {
              this.statusCode = code;
              return this;
            },
            json(body) {
              resolve({ blocked: true, status: this.statusCode, body });
            },
          };
          limiter(req, res, () => resolve({ blocked: false }));
        });

      for (let i = 0; i < 10; i++) {
        const result = await invokeLimiter();
        expect(result.blocked).toBe(false);
      }

      const eleventh = await invokeLimiter();
      expect(eleventh.blocked).toBe(true);
      expect(eleventh.status).toBe(429);
      expect(eleventh.body).toEqual({ message: expect.any(String) });
    });
  });
});

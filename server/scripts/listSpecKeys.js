/**
 * Script liệt kê các key thực tế trong specifications, categories và productTypes trong MongoDB.
 * Usage: node scripts/listSpecKeys.js (chạy từ thư mục server)
 */
const path = require("path");
const mongoose = require("mongoose");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const modelProduct = require("../src/models/products.model");
const modelCategory = require("../src/models/category.model");
const modelProductType = require("../src/models/productType.model");

async function main() {
  const uri = process.env.CONNECT_DB;
  if (!uri) {
    throw new Error("Thiếu biến môi trường CONNECT_DB");
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

  try {
    const [categories, productTypes, products] = await Promise.all([
      modelCategory.find({}, "name slug isActive").lean(),
      modelProductType.find({}, "code name attributesTemplate").lean(),
      modelProduct.find({}, "name brand category componentType specifications").lean(),
    ]);

    const keyStats = new Map();
    for (const product of products) {
      const specs = Array.isArray(product.specifications) ? product.specifications : [];
      for (const spec of specs) {
        const key = String(spec?.key || "").trim().toLowerCase();
        if (!key) continue;
        if (!keyStats.has(key)) {
          keyStats.set(key, { count: 0, labels: new Set(), samples: [] });
        }
        const entry = keyStats.get(key);
        entry.count += 1;
        if (spec.label) entry.labels.add(String(spec.label).trim());
        if (entry.samples.length < 5 && spec.value != null && String(spec.value).trim() !== "") {
          entry.samples.push(spec.value);
        }
      }
    }

    const keysOutput = Array.from(keyStats.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .map(([key, info]) => ({
        key,
        count: info.count,
        labels: Array.from(info.labels),
        samples: info.samples,
      }));

    console.log("=== CATEGORIES ===");
    console.log(JSON.stringify(categories, null, 2));
    console.log("=== PRODUCT TYPES ===");
    console.log(
      JSON.stringify(
        productTypes.map((pt) => ({
          code: pt.code,
          name: pt.name,
          attributeKeys: (pt.attributesTemplate || []).map((a) => ({ key: a.key, label: a.label, inputType: a.inputType })),
        })),
        null,
        2
      )
    );
    console.log(`=== PRODUCTS (${products.length}) ===`);
    console.log("Distinct componentType:", [...new Set(products.map((p) => p.componentType || ""))]);
    console.log("Distinct category IDs:", [...new Set(products.map((p) => (p.category ? String(p.category) : null)))]);
    console.log("=== SPECIFICATION KEYS ===");
    console.log(JSON.stringify(keysOutput, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("Failed to list spec keys:", err.message);
  process.exit(1);
});

const mongoose = require("mongoose");

const Schema = mongoose.Schema;

const compareCacheSchema = new Schema(
  {
    cacheKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    aiResult: {
      type: Schema.Types.Mixed,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      expires: 7 * 24 * 60 * 60, // TTL 7 ngày (604800 giây)
    },
  },
  {
    collection: "CompareCache",
  }
);

module.exports = mongoose.model("CompareCache", compareCacheSchema);

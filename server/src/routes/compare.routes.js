const express = require("express");
const router = express.Router();

const { asyncHandler } = require("../auth/checkAuth");
const compareController = require("../controllers/compare.controller");
const { compareLimiter } = require("../middlewares/compareRateLimiter.middleware");

router.post("/compare-product", compareLimiter, asyncHandler(compareController.compare));
router.post("/compare-product/specs", asyncHandler(compareController.getSpecs));

module.exports = router;

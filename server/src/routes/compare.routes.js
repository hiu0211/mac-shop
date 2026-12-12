const express = require("express");
const router = express.Router();

const { asyncHandler } = require("../auth/checkAuth");
const compareController = require("../controllers/compare.controller");

router.post("/compare-product", asyncHandler(compareController.compare));
router.post("/compare-product/specs", asyncHandler(compareController.getSpecs));

module.exports = router;

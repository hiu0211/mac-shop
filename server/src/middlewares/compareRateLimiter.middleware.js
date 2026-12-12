const { rateLimit } = require("express-rate-limit");

const createCompareLimiter = () =>
  rateLimit({
    windowMs: 60 * 1000, // 1 phút
    limit: 10, // Tối đa 10 request / phút / IP
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        message: "Bạn đã gửi quá nhiều yêu cầu so sánh AI. Vui lòng thử lại sau 1 phút.",
      });
    },
  });

const compareLimiter = createCompareLimiter();

module.exports = {
  compareLimiter,
  createCompareLimiter,
};

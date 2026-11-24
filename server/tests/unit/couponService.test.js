const modelCoupon = require('../../src/models/coupon.model');
const modelCouponUsage = require('../../src/models/couponUsage.model');
const {
    normalizeCode,
    computeDiscount,
    validateCouponForCart,
    recalculateCartTotals,
} = require('../../src/services/couponService');
const { BadRequestError } = require('../../src/core/error.response');

// Mock mongoose models
jest.mock('../../src/models/coupon.model');
jest.mock('../../src/models/couponUsage.model');

describe('Unit Test: Coupon Service (Nghiệp vụ Mã giảm giá)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('1. Kiểm thử hàm chuẩn hóa mã: normalizeCode', () => {
        test('TC-CPN-01: Chuẩn hóa mã thành chữ in hoa và loại bỏ khoảng trắng thừa', () => {
            expect(normalizeCode('  macbook2026 ')).toBe('MACBOOK2026');
            expect(normalizeCode('sale_50k')).toBe('SALE_50K');
        });

        test('TC-CPN-02: Xử lý an toàn khi mã là null hoặc undefined', () => {
            expect(normalizeCode(null)).toBe('');
            expect(normalizeCode(undefined)).toBe('');
            expect(normalizeCode('')).toBe('');
        });
    });

    describe('2. Kiểm thử logic tính chiết khấu: computeDiscount', () => {
        test('TC-CPN-03: Giỏ hàng có tổng tiền <= 0 thì giảm giá = 0 và tổng cuối = 0', () => {
            const resZero = computeDiscount({ type: 'PERCENT', value: 10, cartTotal: 0 });
            const resNegative = computeDiscount({ type: 'FIXED', value: 100000, cartTotal: -50000 });

            expect(resZero).toEqual({ discount: 0, finalTotal: 0 });
            expect(resNegative).toEqual({ discount: 0, finalTotal: 0 });
        });

        test('TC-CPN-04: Tính giảm giá theo phần trăm (%) chính xác', () => {
            // Giảm 10% trên đơn 30.000.000đ -> giảm 3.000.000đ
            const res = computeDiscount({
                type: 'PERCENT',
                value: 10,
                cartTotal: 30000000,
            });
            expect(res.discount).toBe(3000000);
            expect(res.finalTotal).toBe(27000000);
        });

        test('TC-CPN-05: Áp dụng trần giảm tối đa (maxDiscount) khi giảm theo %', () => {
            // Giảm 20% trên đơn 20.000.000đ lý thuyết là 4.000.000đ, nhưng trần là 1.000.000đ
            const res = computeDiscount({
                type: 'PERCENT',
                value: 20,
                cartTotal: 20000000,
                maxDiscount: 1000000,
            });
            expect(res.discount).toBe(1000000);
            expect(res.finalTotal).toBe(19000000);
        });

        test('TC-CPN-06: Giảm giá tiền mặt cố định (FIXED)', () => {
            const res = computeDiscount({
                type: 'FIXED',
                value: 500000,
                cartTotal: 5000000,
            });
            expect(res.discount).toBe(500000);
            expect(res.finalTotal).toBe(4500000);
        });

        test('TC-CPN-07: Giá trị giảm lớn hơn tổng giỏ hàng thì tiền thanh toán không được âm', () => {
            // Mã giảm 5.000.000đ cho đơn hàng chỉ 2.000.000đ
            const res = computeDiscount({
                type: 'FIXED',
                value: 5000000,
                cartTotal: 2000000,
            });
            expect(res.discount).toBe(2000000); // Giảm tối đa bằng giỏ hàng
            expect(res.finalTotal).toBe(0); // Không âm
        });
    });

    describe('3. Kiểm thử xác thực mã giảm giá: validateCouponForCart', () => {
        test('TC-CPN-08: Ném lỗi nếu mã rỗng', async () => {
            await expect(
                validateCouponForCart({ couponCode: '  ', userId: 'user123', cartTotal: 1000000 })
            ).rejects.toThrow(BadRequestError);
        });

        test('TC-CPN-09: Ném lỗi nếu mã không tồn tại trong hệ thống', async () => {
            modelCoupon.findOne.mockResolvedValue(null);

            await expect(
                validateCouponForCart({ couponCode: 'NOT_EXIST', userId: 'user123', cartTotal: 1000000 })
            ).rejects.toThrow('Mã giảm giá không tồn tại');
        });

        test('TC-CPN-10: Ném lỗi nếu mã đang ở trạng thái INACTIVE', async () => {
            modelCoupon.findOne.mockResolvedValue({
                code: 'DISABLED10',
                status: 'INACTIVE',
            });

            await expect(
                validateCouponForCart({ couponCode: 'DISABLED10', userId: 'user123', cartTotal: 1000000 })
            ).rejects.toThrow('Mã giảm giá đang bị vô hiệu hóa');
        });

        test('TC-CPN-11: Ném lỗi và vô hiệu hóa mã nếu mã đã hết hạn', async () => {
            modelCoupon.findOne.mockResolvedValue({
                _id: 'coupon_id_1',
                code: 'EXPIRED_CODE',
                status: 'ACTIVE',
                endAt: new Date(Date.now() - 3600000), // Đã hết hạn 1 tiếng trước
                startAt: new Date(Date.now() - 7200000),
            });
            modelCoupon.updateOne.mockResolvedValue({ modifiedCount: 1 });

            await expect(
                validateCouponForCart({ couponCode: 'EXPIRED_CODE', userId: 'user123', cartTotal: 1000000 })
            ).rejects.toThrow('Mã giảm giá đã hết hạn');

            expect(modelCoupon.updateOne).toHaveBeenCalledWith(
                { _id: 'coupon_id_1' },
                { $set: { status: 'INACTIVE' } }
            );
        });

        test('TC-CPN-12: Ném lỗi nếu đơn hàng chưa đạt giá trị tối thiểu (minOrderValue)', async () => {
            modelCoupon.findOne.mockResolvedValue({
                _id: 'coupon_id_2',
                code: 'MIN_50M',
                status: 'ACTIVE',
                startAt: new Date(Date.now() - 3600000),
                endAt: new Date(Date.now() + 3600000),
                minOrderValue: 50000000,
            });

            // Giỏ hàng chỉ 20 triệu < 50 triệu
            await expect(
                validateCouponForCart({ couponCode: 'MIN_50M', userId: 'user123', cartTotal: 20000000 })
            ).rejects.toThrow('Đơn hàng chưa đạt giá trị tối thiểu');
        });

        test('TC-CPN-13: Ném lỗi nếu mã đã hết lượt dùng toàn hệ thống (totalUsageLimit)', async () => {
            modelCoupon.findOne.mockResolvedValue({
                _id: 'coupon_id_3',
                code: 'LIMITED_100',
                status: 'ACTIVE',
                startAt: new Date(Date.now() - 3600000),
                endAt: new Date(Date.now() + 3600000),
                totalUsageLimit: 100,
                usedCount: 100,
            });

            await expect(
                validateCouponForCart({ couponCode: 'LIMITED_100', userId: 'user123', cartTotal: 1000000 })
            ).rejects.toThrow('Mã giảm giá đã hết lượt sử dụng');
        });

        test('TC-CPN-14: Ném lỗi nếu người dùng đã dùng hết số lần cho phép của cá nhân', async () => {
            modelCoupon.findOne.mockResolvedValue({
                _id: 'coupon_id_4',
                code: 'ONCE_PER_USER',
                status: 'ACTIVE',
                startAt: new Date(Date.now() - 3600000),
                endAt: new Date(Date.now() + 3600000),
                perUserUsageLimit: 1,
            });
            modelCouponUsage.countDocuments.mockResolvedValue(1);

            await expect(
                validateCouponForCart({ couponCode: 'ONCE_PER_USER', userId: 'user123', cartTotal: 1000000 })
            ).rejects.toThrow('Bạn đã dùng mã này tối đa số lần cho phép');
        });

        test('TC-CPN-15: Áp dụng mã thành công khi thỏa mãn toàn bộ điều kiện', async () => {
            modelCoupon.findOne.mockResolvedValue({
                _id: 'coupon_id_ok',
                code: 'APPLE10',
                status: 'ACTIVE',
                type: 'PERCENT',
                value: 10,
                maxDiscount: 2000000,
                startAt: new Date(Date.now() - 3600000),
                endAt: new Date(Date.now() + 3600000),
                minOrderValue: 10000000,
                totalUsageLimit: 50,
                usedCount: 10,
                perUserUsageLimit: 2,
            });
            modelCouponUsage.countDocuments.mockResolvedValue(0);

            const result = await validateCouponForCart({
                couponCode: 'APPLE10',
                userId: 'user123',
                cartTotal: 15000000,
            });

            expect(result.coupon.code).toBe('APPLE10');
            expect(result.discount).toBe(1500000); // 10% của 15 triệu
            expect(result.finalTotal).toBe(13500000);
        });
    });

    describe('4. Kiểm thử tính toán lại giỏ hàng: recalculateCartTotals', () => {
        test('TC-CPN-16: Khi giỏ hàng không có couponCode thì reset giảm giá về 0', async () => {
            const cart = {
                totalPrice: 20000000,
                couponCode: '',
                discountAmount: 500000,
                totalPriceAfterDiscount: 19500000,
            };

            const res = await recalculateCartTotals({ cart, userId: 'user123' });
            expect(res.applied).toBe(false);
            expect(cart.discountAmount).toBe(0);
            expect(cart.totalPriceAfterDiscount).toBe(20000000);
        });

        test('TC-CPN-17: Khi mã coupon hợp lệ, cập nhật thông tin chiết khấu vào cart', async () => {
            modelCoupon.findOne.mockResolvedValue({
                _id: 'c1',
                code: 'MAC500K',
                status: 'ACTIVE',
                type: 'FIXED',
                value: 500000,
                startAt: new Date(Date.now() - 1000),
                endAt: new Date(Date.now() + 10000),
            });

            const cart = {
                totalPrice: 10000000,
                couponCode: 'MAC500K',
            };

            const res = await recalculateCartTotals({ cart, userId: 'user123' });
            expect(res.applied).toBe(true);
            expect(cart.discountAmount).toBe(500000);
            expect(cart.totalPriceAfterDiscount).toBe(9500000);
            expect(cart.couponId).toBe('c1');
        });
    });
});

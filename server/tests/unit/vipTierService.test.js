const modelVipTier = require('../../src/models/vipTier.model');
const {
    slugifyKey,
    calculateTierFromSpending,
    getDiscountRateByTier,
    getNextTierInfo,
} = require('../../src/services/vipTierService');

// Mock modelVipTier
jest.mock('../../src/models/vipTier.model');

describe('Unit Test: VIP Tier Service', () => {
    const MOCK_VIP_TIERS = [
        { key: 'none', name: 'Thành viên', minSpending: 0, discountRate: 0, color: '#8c8c8c', orderIndex: 0 },
        { key: 'dong', name: 'Đồng', minSpending: 5000000, discountRate: 2, color: '#cd7f32', orderIndex: 1 },
        { key: 'bac', name: 'Bạc', minSpending: 20000000, discountRate: 5, color: '#c0c0c0', orderIndex: 2 },
        { key: 'vang', name: 'Vàng', minSpending: 50000000, discountRate: 10, color: '#ffd700', orderIndex: 3 },
        { key: 'kimcuong', name: 'Kim cương', minSpending: 100000000, discountRate: 15, color: '#b9f2ff', orderIndex: 4 },
    ];

    beforeEach(() => {
        jest.clearAllMocks();
        modelVipTier.countDocuments.mockResolvedValue(5);
        modelVipTier.find.mockReturnValue({
            sort: jest.fn().mockReturnValue({
                lean: jest.fn().mockResolvedValue(MOCK_VIP_TIERS),
            }),
        });
    });

    describe('1. Kiểm thử hàm chuẩn hóa khóa: slugifyKey', () => {
        test('TC-VIP-01: Chuyển đổi tên tiếng Việt có dấu thành key slug không dấu', () => {
            expect(slugifyKey('Bạch Kim')).toBe('bachkim');
            expect(slugifyKey('Kim Cương')).toBe('kimcuong');
            expect(slugifyKey('Đồng')).toBe('dong');
            expect(slugifyKey('Vàng')).toBe('vang');
        });

        test('TC-VIP-02: Xử lý ký tự đặc biệt, viết hoa thường và khoảng trắng', () => {
            expect(slugifyKey('  VIP Member #1  ')).toBe('vipmember1');
            expect(slugifyKey('Hạng Siêu Cấp 2026!')).toBe('hangsieucap2026');
        });

        test('TC-VIP-03: Trả về chuỗi rỗng khi đầu vào không hợp lệ', () => {
            expect(slugifyKey(null)).toBe('');
            expect(slugifyKey(undefined)).toBe('');
            expect(slugifyKey('')).toBe('');
            expect(slugifyKey(12345)).toBe('');
        });
    });

    describe('2. Kiểm thử xác định hạng dựa trên chi tiêu: calculateTierFromSpending', () => {
        test('TC-VIP-04: Chi tiêu < 5 triệu phải thuộc hạng none (Thành viên)', async () => {
            const tier0 = await calculateTierFromSpending(0);
            const tier3M = await calculateTierFromSpending(3000000);
            expect(tier0).toBe('none');
            expect(tier3M).toBe('none');
        });

        test('TC-VIP-05: Chi tiêu từ 5tr đến dưới 20tr phải thuộc hạng Đồng', async () => {
            const tierExact = await calculateTierFromSpending(5000000);
            const tierMid = await calculateTierFromSpending(15000000);
            expect(tierExact).toBe('dong');
            expect(tierMid).toBe('dong');
        });

        test('TC-VIP-06: Chi tiêu từ 20tr đến dưới 50tr phải thuộc hạng Bạc', async () => {
            const tier = await calculateTierFromSpending(30000000);
            expect(tier).toBe('bac');
        });

        test('TC-VIP-07: Chi tiêu từ 50tr đến dưới 100tr phải thuộc hạng Vàng', async () => {
            const tier = await calculateTierFromSpending(75000000);
            expect(tier).toBe('vang');
        });

        test('TC-VIP-08: Chi tiêu >= 100 triệu phải đạt hạng Kim Cương', async () => {
            const tierExact = await calculateTierFromSpending(100000000);
            const tierHigh = await calculateTierFromSpending(250000000);
            expect(tierExact).toBe('kimcuong');
            expect(tierHigh).toBe('kimcuong');
        });

        test('TC-VIP-09: Xử lý giá trị chi tiêu bất thường (âm hoặc chuỗi không phải số)', async () => {
            const tierNegative = await calculateTierFromSpending(-500000);
            const tierInvalid = await calculateTierFromSpending('không-phải-số');
            expect(tierNegative).toBe('none');
            expect(tierInvalid).toBe('none');
        });
    });

    describe('3. Kiểm thử tỷ lệ chiết khấu: getDiscountRateByTier', () => {
        test('TC-VIP-10: Trả về chính xác % chiết khấu của từng hạng VIP', async () => {
            expect(await getDiscountRateByTier('none')).toBe(0);
            expect(await getDiscountRateByTier('dong')).toBe(2);
            expect(await getDiscountRateByTier('bac')).toBe(5);
            expect(await getDiscountRateByTier('vang')).toBe(10);
            expect(await getDiscountRateByTier('kimcuong')).toBe(15);
        });

        test('TC-VIP-11: Trả về 0% cho hạng không tồn tại hoặc null', async () => {
            expect(await getDiscountRateByTier(null)).toBe(0);
            expect(await getDiscountRateByTier('hang_la')).toBe(0);
        });
    });

    describe('4. Kiểm thử tiến trình lên hạng: getNextTierInfo', () => {
        test('TC-VIP-12: Tính đúng số tiền còn thiếu và % tiến độ cho hạng thành viên', async () => {
            // Hạng 'none', chi tiêu 2.500.000đ -> mốc tiếp theo là 'dong' (5.000.000đ)
            const info = await getNextTierInfo('none', 2500000);
            expect(info.isMaxTier).toBe(false);
            expect(info.nextTierKey).toBe('dong');
            expect(info.remainingAmount).toBe(2500000);
            expect(info.progressPercent).toBe(50);
        });

        test('TC-VIP-13: Khi đạt hạng cao nhất (kimcuong), cờ isMaxTier phải là true', async () => {
            const info = await getNextTierInfo('kimcuong', 120000000);
            expect(info.isMaxTier).toBe(true);
            expect(info.remainingAmount).toBe(0);
            expect(info.progressPercent).toBe(100);
        });
    });
});

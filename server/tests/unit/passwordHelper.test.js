const { generateRandomPassword } = require('../../src/utils/passwordHelper');

describe('Unit Test: Password Helper (generateRandomPassword)', () => {
    test('TC-PWD-01: Nên sinh mật khẩu có độ dài mặc định là 12 ký tự', () => {
        const password = generateRandomPassword();
        expect(typeof password).toBe('string');
        expect(password.length).toBe(12);
    });

    test('TC-PWD-02: Nên sinh mật khẩu với độ dài tùy chỉnh chính xác', () => {
        expect(generateRandomPassword(8).length).toBe(8);
        expect(generateRandomPassword(16).length).toBe(16);
        expect(generateRandomPassword(24).length).toBe(24);
    });

    test('TC-PWD-03: Mật khẩu phải luôn chứa ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số', () => {
        // Kiểm tra 20 lần sinh ngẫu nhiên liên tiếp để bảo đảm xác suất thỏa mãn 100%
        for (let i = 0; i < 20; i++) {
            const password = generateRandomPassword(12);
            expect(/[A-Z]/.test(password)).toBe(true); // Có chữ hoa
            expect(/[a-z]/.test(password)).toBe(true); // Có chữ thường
            expect(/[0-9]/.test(password)).toBe(true); // Có chữ số
        }
    });

    test('TC-PWD-04: Đảm bảo tính ngẫu nhiên giữa các lần sinh mật khẩu', () => {
        const pwd1 = generateRandomPassword(16);
        const pwd2 = generateRandomPassword(16);
        expect(pwd1).not.toBe(pwd2);
    });
});

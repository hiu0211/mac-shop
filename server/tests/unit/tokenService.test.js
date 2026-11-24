const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const modelApiKey = require('../../src/models/apiKey.model');
const {
    createApiKey,
    createToken,
    createRefreshToken,
    verifyToken,
} = require('../../src/services/tokenSevices');
const { BadUserRequestError } = require('../../src/core/error.response');

// Mock modelApiKey
jest.mock('../../src/models/apiKey.model');

describe('Unit Test: Token Service (Xác thực JWT với RSA-2048)', () => {
    let testKeyPair;
    const mockUserId = '654321abcdef123456789012';

    beforeAll(() => {
        // Sinh cặp khóa RSA thực tế để kiểm thử xác thực chữ ký
        const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
        testKeyPair = {
            privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }),
            publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
        };
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('TC-TOK-01: Tạo cặp khóa RSA cho người dùng (createApiKey)', async () => {
        const mockSave = jest.fn().mockResolvedValue({
            userId: mockUserId,
            publicKey: 'test-public-key',
            privateKey: 'test-private-key',
        });

        modelApiKey.mockImplementation((data) => ({
            ...data,
            save: mockSave,
        }));

        await createApiKey(mockUserId);
        expect(mockSave).toHaveBeenCalledTimes(1);
    });

    test('TC-TOK-02: Ký Token thành công bằng khóa riêng RSA (RS256)', async () => {
        modelApiKey.findOne.mockResolvedValue({
            userId: mockUserId,
            privateKey: testKeyPair.privateKey,
            publicKey: testKeyPair.publicKey,
        });

        const payload = { id: mockUserId, email: 'user@macshop.vn', role: 'user' };
        const token = await createToken(payload);

        expect(typeof token).toBe('string');

        // Giải mã và kiểm tra chữ ký với public key
        const decoded = jwt.verify(token, testKeyPair.publicKey, { algorithms: ['RS256'] });
        expect(decoded.id).toBe(mockUserId);
        expect(decoded.email).toBe('user@macshop.vn');
    });

    test('TC-TOK-03: Ký Refresh Token thành công', async () => {
        modelApiKey.findOne.mockResolvedValue({
            userId: mockUserId,
            privateKey: testKeyPair.privateKey,
        });

        const payload = { id: mockUserId };
        const refreshToken = await createRefreshToken(payload);

        expect(typeof refreshToken).toBe('string');
        const decoded = jwt.decode(refreshToken);
        expect(decoded.id).toBe(mockUserId);
    });

    test('TC-TOK-04: Xác thực Token hợp lệ (verifyToken)', async () => {
        modelApiKey.findOne.mockResolvedValue({
            userId: mockUserId,
            publicKey: testKeyPair.publicKey,
        });

        const token = jwt.sign(
            { id: mockUserId, email: 'user@macshop.vn' },
            testKeyPair.privateKey,
            { algorithm: 'RS256', expiresIn: '15m' }
        );

        const verified = await verifyToken(token);
        expect(verified.id).toBe(mockUserId);
        expect(verified.email).toBe('user@macshop.vn');
    });

    test('TC-TOK-05: Từ chối và ném lỗi khi Token bị giả mạo chữ ký', async () => {
        modelApiKey.findOne.mockResolvedValue({
            userId: mockUserId,
            publicKey: testKeyPair.publicKey,
        });

        // Tạo token với khóa RSA khác (giả mạo)
        const fakePair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
        const fakeToken = jwt.sign(
            { id: mockUserId, email: 'fake@macshop.vn' },
            fakePair.privateKey,
            { algorithm: 'RS256', expiresIn: '15m' }
        );

        await expect(verifyToken(fakeToken)).rejects.toThrow(BadUserRequestError);
    });

    test('TC-TOK-06: Ném lỗi nếu không tìm thấy ApiKey của người dùng', async () => {
        modelApiKey.findOne.mockResolvedValue(null);

        const payload = { id: mockUserId };
        await expect(createToken(payload)).rejects.toThrow('Private key not found for user');
    });
});

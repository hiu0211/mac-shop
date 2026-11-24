/**
 * KỊCH BẢN KIỂM THỬ HIỆU NĂNG VÀ TẢI CHỊU ĐỰNG (LOAD TESTING) CHO MAC-SHOP
 * Sử dụng thư viện: Autocannon
 * Chạy: node tests/load/load-test.js
 */

const autocannon = require('autocannon');

const BASE_URL = process.env.TEST_TARGET_URL || 'http://localhost:5000';

async function runBenchmark(title, options) {
    console.log(`\n======================================================`);
    console.log(`🚀 BẮT ĐẦU: ${title}`);
    console.log(`👉 Target: ${options.url}`);
    console.log(`👉 Đồng thời (Connections): ${options.connections} CCU`);
    console.log(`👉 Thời gian chạy (Duration): ${options.duration}s`);
    console.log(`======================================================`);

    return new Promise((resolve) => {
        const instance = autocannon(options, (err, result) => {
            if (err) {
                console.error('Lỗi khi chạy benchmark:', err);
                return resolve(null);
            }

            console.log(`\n📊 KẾT QUẢ: ${title}`);
            console.log(`------------------------------------------------------`);
            console.log(`✔ Tổng số requests hoàn thành: ${result.requests.total}`);
            console.log(`✔ Tốc độ xử lý (Throughput):   ${result.requests.average} req/sec`);
            console.log(`✔ Băng thông mạng:              ${(result.throughput.average / 1024 / 1024).toFixed(2)} MB/sec`);
            console.log(`✔ Độ trễ trung bình (Latency):  ${result.latency.average} ms`);
            console.log(`✔ Độ trễ p50 (50% requests):    ${result.latency.p50} ms`);
            console.log(`✔ Độ trễ p95 (95% requests):    ${result.latency.p95} ms`);
            console.log(`✔ Độ trễ p99 (99% requests):    ${result.latency.p99} ms`);
            console.log(`✔ Số lỗi HTTP 4xx/5xx:          ${result.non2xx}`);
            console.log(`------------------------------------------------------\n`);
            resolve(result);
        });

        autocannon.track(instance, { renderProgressBar: true });
    });
}

async function main() {
    console.log('--- KHỞI TẠO BỘ KIỂM THỬ HIỆU NĂNG HỆ THỐNG MAC-SHOP ---');
    console.log(`Server endpoint: ${BASE_URL}\n`);

    // Kịch bản 1: Đo tải đọc danh sách sản phẩm (50 CCU trong 10s)
    await runBenchmark('KỊCH BẢN 1: Tải đọc dữ liệu sản phẩm (GET /api/all-product)', {
        url: `${BASE_URL}/api/all-product`,
        method: 'GET',
        connections: 50,
        duration: 10,
    });

    // Kịch bản 2: Đo tải lọc và tìm kiếm sản phẩm (50 CCU trong 10s)
    await runBenchmark('KỊCH BẢN 2: Tải lọc sản phẩm theo hãng & giá (POST /api/filter-product)', {
        url: `${BASE_URL}/api/filter-product`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            brand: 'Apple',
            minPrice: 10000000,
            maxPrice: 40000000,
            page: 1,
            limit: 12,
        }),
        connections: 50,
        duration: 10,
    });

    console.log('🎉 Hoàn thành toàn bộ kịch bản kiểm thử tải.');
}

if (require.main === module) {
    main();
}

module.exports = { runBenchmark };

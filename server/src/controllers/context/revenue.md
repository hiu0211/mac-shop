# Context Module: Revenue (Thống kê Doanh thu & Lợi nhuận)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Revenue** trong hệ thống `mac-shop`, dựa trên file chính [revenue.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/revenue.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Revenue** cung cấp báo cáo phân tích tài chính, doanh thu và hiệu quả kinh doanh chuyên sâu cho quản trị viên:
- Báo cáo tài chính tổng quan (Summary Metrics): Tính toán tổng doanh thu (`total_revenue`), số đơn hàng (`total_orders`), tổng số lượng sản phẩm bán ra (`total_items_sold`), tiền giảm giá (`total_discount`), giá trị đơn hàng trung bình (AOV), doanh thu theo cổng thanh toán (COD vs VNPay), tổng vốn nhập hàng (`cost_of_goods`), lợi nhuận gộp (`gross_profit`) và biên lợi nhuận (`profit_margin` %).
- Phân tích biểu đồ xu hướng (Chart Breakdown): Nhóm biểu đồ doanh thu & lợi nhuận theo Ngày (`day`), Tuần (`week`) hoặc Tháng (`month`) trong khoảng thời gian tùy chọn.
- Xếp hạng Sản phẩm bán chạy (Top Products & Color Breakdown): Top 10 sản phẩm đóng góp doanh thu cao nhất, phân tích chi tiết doanh thu theo từng biến thể màu sắc (`color_breakdown`).
- Xếp hạng Khách hàng thân thiết (Top Customers): Top 10 khách hàng chi tiêu nhiều nhất trong khoảng thời gian phân tích.

### Các Actor liên quan
- **Admin**: Xem báo cáo doanh thu & lợi nhuận qua endpoint `/api/revenue/statistics`. Bắt buộc xác thực middleware `authAdmin`.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [revenue.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/revenue.controller.js) | Xử lý truy vấn đơn hàng đã giao (`delivered`), tính toán vốn hàng bán, phân bổ doanh thu từng dòng sản phẩm và tổng hợp báo cáo. |
| **Routes** | [revenue.route.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/revenue.route.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Mount tại đường dẫn `/api/revenue`, yêu cầu middleware `authAdmin`. |
| **Models** | `server/src/models/payments.model.js` | Schema đơn hàng dùng để lọc các đơn có `statusOrder: 'delivered'`. |
| | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Schema sản phẩm dùng để lấy giá vốn (`costPrice`) và thông tin màu sắc. |
| | `server/src/models/users.model.js` | Schema người dùng dùng để enrich thông tin khách hàng mua nhiều nhất. |
| **Middleware** | [checkAuth.js](file:///e:/React%20+%20Node/mac-shop/server/src/auth/checkAuth.js) | Middleware `authAdmin` bảo vệ API báo cáo doanh thu. |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Truy vấn & Lọc điều kiện đơn hàng (`getRevenueStatistics`)
1. **Input Parameters**: `start_date` (YYYY-MM-DD), `end_date` (YYYY-MM-DD), `group_by` (`day` / `week` / `month`).
2. **Validate Khung thời gian**:
   - Bắt buộc kiểm tra đúng định dạng YYYY-MM-DD. `start_date <= end_date`.
   - Khoảng thời gian tối đa cho phép là **5 năm** (`MAX_DATE_RANGE_DAYS = 366 * 5`).
3. **Điều kiện ghi nhận Doanh thu (Business Rule)**:
   - *Rule nghiệp vụ quan trọng*: Doanh thu chỉ được ghi nhận chính thức khi đơn hàng đã giao thành công: `statusOrder: 'delivered'`. Các đơn đang chờ, đang giao hoặc đã hủy đều bị loại trừ.

---

### 3.2. Tính toán Giá vốn & Lợi nhuận gộp (Cost of Goods & Profit)
1. Controller duyệt qua mảng `products` của từng đơn hàng `delivered`.
2. Tra cứu `costPrice` (Giá vốn nhập hàng) trong `modelProduct`.
3. `costOfGoods` (Tổng vốn) = `sum(line.quantity * product.costPrice)`.
4. `gross_profit` (Lợi nhuận gộp) = `total_revenue - costOfGoods`.
5. `profit_margin` (Biên lợi nhuận %) = `Math.round((gross_profit / total_revenue) * 10000) / 100`.

---

### 3.3. Phân bổ Doanh thu dòng Sản phẩm (Proportional Revenue Allocation)
- Khi một đơn hàng có Coupon giảm giá, tổng tiền thanh toán của đơn hàng (`order.totalPrice`) nhỏ hơn tổng giá trị niêm yết các món hàng.
- Để tính doanh thu chính xác cho từng sản phẩm và từng màu sắc:
  - Controller tính tỷ lệ doanh thu thuần của từng dòng sản phẩm: `lineRevenue = grossLineRevenue * (orderNetRevenue / grossOrderRevenue)`.
  - Giúp số liệu doanh thu của từng sản phẩm khớp 100% với tổng doanh thu thực tế thu về.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request (Params: start_date, end_date, group_by)
   │
   ▼
[routes/revenue.route.js] ──(authAdmin Middleware)──► [controllers/revenue.controller.js]
                                                                  │
         ┌────────────────────────────────────────────────────────┼────────────────────────────────────────────────────────┐
         ▼                                                        ▼                                                        ▼
[models/payments.model]                                 [models/products.model]                                  [models/users.model]
(Filter statusOrder: 'delivered')                       (Fetch costPrice & colorOptions)                         (Enrich Customer Profile)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/revenue/statistics` | `authAdmin` | Query: `start_date`, `end_date`, `group_by` | Báo cáo chi tiết `summary`, `chart_data`, `top_products`, `top_customers` |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!IMPORTANT]
> **Giới hạn Khung thời gian Lọc**
> Để tránh làm sập server do xử lý lượng đơn hàng khổng lồ in-memory, API giới hạn khoảng ngày lọc tối đa là 5 năm (`MAX_DATE_RANGE_DAYS = 1830 ngày`).

> [!NOTE]
> **Yêu cầu nhập Giá vốn (`costPrice`)**
> Độ chính xác của Chỉ số Lợi nhuận gộp (`gross_profit`) và Lợi nhuận từng sản phẩm phụ thuộc vào trường `costPrice` khi Admin nhập/sửa sản phẩm. Nếu `costPrice = 0` (chưa nhập), hệ thống sẽ coi như giá vốn bằng 0 và lợi nhuận bằng 100% doanh thu của món đó.

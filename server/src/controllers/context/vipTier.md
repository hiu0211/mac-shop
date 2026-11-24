# Context Module: VipTier (Bậc hạng thành viên VIP)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **VipTier** trong hệ thống `mac-shop`, dựa trên file chính [vipTier.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/vipTier.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **VipTier** quản lý chính sách tri ân & chăm sóc khách hàng thân thiết theo từng bậc hạng VIP (ví dụ: Bạc, Vàng, Kim Cương...):
- Cấu hình bậc hạng (Admin CRUD): Quy định tên hạng (`name`), mức chi tiêu tối thiểu trong năm (`minSpending`), tỷ lệ giảm giá trực tiếp trên giỏ hàng (`discountRate` %) và màu sắc đại diện (`color`).
- Xem danh sách bậc hạng công khai: Cho phép khách hàng xem điều kiện và quyền lợi của các bậc hạng VIP.
- Tính toán ưu đãi giỏ hàng: Cung cấp quy tắc tính phần trăm giảm giá tự động khi người dùng đạt mốc chi tiêu trong năm.

### Các Actor liên quan
- **Customer / Guest**: Xem các bậc hạng VIP và quyền lợi chiết khấu tương ứng (`GET /api/vip-tiers`).
- **Admin**: Tạo mới, chỉnh sửa, xóa và quản lý danh sách bậc hạng VIP qua các API `/api/admin/vip-tiers*`.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [vipTier.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/vipTier.controller.js) | Điều hướng request CRUD bậc hạng VIP, gọi service `vipTierService`. |
| **Routes** | [vipTier.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/vipTier.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo API công khai cho khách hàng và API quản trị cho Admin (`authAdmin`). |
| **Models** | `server/src/models/vipTier.model.js` | Schema Mongoose định nghĩa collection `vipTier` (`name`, `key`, `minSpending`, `discountRate`, `color`). |
| **Services** | `server/src/services/vipTierService.js` | Service lõi xử lý CRUD DB, sắp xếp bậc hạng theo mức chi tiêu, và tính toán xếp hạng tự động cho User (`ensureCurrentYearUserTier`, `getDiscountRateByTier`). |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Tạo mới & Cập nhật Bậc hạng VIP (Admin)
1. **Input**: `name` (Bắt buộc), `minSpending` (Mức chi tiêu tối thiểu VNĐ), `discountRate` (% giảm giá), `color` (Mã màu HEX đại diện UI).
2. **Xử lý Service (`vipTierService`)**:
   - Tự động chuẩn hóa `key` duy nhất dựa theo `name` (VD: "Kim Cương" -> `kim-cuong`).
   - Lưu hoặc cập nhật thông tin trong collection `vipTier`.
3. **Sắp xếp theo thứ tự**: Các bậc hạng được sắp xếp tăng dần theo mức chi tiêu tối thiểu `minSpending`.

---

### 3.2. Tích hợp Xếp hạng & Ưu đãi với User & Cart
- Khi khách hàng mua sắm thành công (Thanh toán hoàn tất trong [payments.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/payments.controller.js)):
  - Tổng số tiền đơn hàng được cộng dồn vào `yearlySpending` của tài khoản trong năm hiện tại (`spendingYear`).
  - Hệ thống tự động so sánh `yearlySpending` với danh sách `vipTier` để nâng/hạ hạng `vipTier` cho User.
- Khi hiển thị giỏ hàng ([cart.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/cart.controller.js)):
  - Lấy `vipDiscountRate` từ bậc hạng hiện tại.
  - Tự động trừ thêm `vipDiscountAmount` vào tổng số tiền thanh toán của đơn hàng.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request 
   │
   ▼
[routes/vipTier.routes.js] ──(authAdmin if Admin)──► [controllers/vipTier.controller.js]
                                                                │
                                                                ▼
                                                   [services/vipTierService.js]
                                                                │
                                                                ▼
                                                    [models/vipTier.model]
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/vip-tiers` | *(Public)* | Không | Danh sách các bậc hạng VIP (đã xếp theo minSpending) |
| `GET` | `/api/admin/vip-tiers` | `authAdmin` | Không | Danh sách các bậc hạng VIP cho Admin |
| `POST` | `/api/admin/vip-tiers` | `authAdmin` | Body: `name`, `minSpending`, `discountRate`, `color` | VipTier mới khởi tạo (Status 201) |
| `PUT` | `/api/admin/vip-tiers/:id` | `authAdmin` | Params: `id`, Body: updated fields | VipTier sau cập nhật |
| `DELETE` | `/api/admin/vip-tiers/:id` | `authAdmin` | Params: `id` | Thông báo xóa bậc hạng thành công |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!IMPORTANT]
> **Cơ chế tính doanh số theo Năm (`spendingYear`)**
> Hạng VIP được tính dựa trên doanh số tích lũy của **năm hiện tại**. Khi bước sang năm mới (Ví dụ từ 2025 sang 2026), hàm `ensureCurrentYearUserTier` sẽ tự động reset `yearlySpending = 0` và cập nhật lại `spendingYear = năm mới` cho người dùng.

> [!NOTE]
> **Chiết khấu chồng (`VIP Discount` + `Coupon`)**
> Giảm giá hạng VIP và mã giảm giá Coupon có thể được áp dụng đồng thời trong Giỏ hàng. Tiền giảm giá VIP tính theo phần trăm tổng tiền trước coupon, sau đó cộng dồn với tiền giảm của Coupon.

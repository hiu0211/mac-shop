# Context Module: Coupons (Mã giảm giá & Khuyến mãi)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Coupons** trong hệ thống `mac-shop`, dựa trên file chính [coupons.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/coupons.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Coupons** chịu trách nhiệm quản lý toàn bộ hệ thống mã giảm giá (Voucher / Coupon) cho cửa hàng:
- Quản lý mã giảm giá (Admin CRUD): Khởi tạo mã, quy định loại giảm giá (`PERCENT` hoặc `FIXED`), thiết lập điều kiện đơn hàng tối thiểu (`minOrderValue`), số tiền giảm tối đa (`maxDiscount`), giới hạn số lượt sử dụng toàn hệ thống (`totalUsageLimit`) và cho từng người dùng (`perUserUsageLimit`).
- Xác thực & Áp dụng coupon (`validateCoupon`, `applyCoupon`): Kiểm tra tính hợp lệ của coupon dựa theo giá trị giỏ hàng, thời hạn sử dụng và số lần sử dụng của người dùng.
- Tự động hủy coupon hết hạn: Tự động quét và cập nhật trạng thái `status: 'INACTIVE'` cho các coupon đã quá ngày kết thúc (`endAt`).
- Ghi nhận lịch sử sử dụng (`recordCouponUsage`): Đếm số lượt đã dùng (`usedCount`) và lưu lịch sử từng đơn hàng sử dụng mã vào `couponUsage`.

### Các Actor liên quan
- **Admin**: Quản lý toàn bộ danh sách mã giảm giá (thêm, sửa, đổi trạng thái, xóa) qua các API `/api/admin/coupons*`.
- **Customer / User**: Xem danh sách mã giảm giá khả dụng (`GET /api/coupons`), kiểm tra tính hợp lệ và áp dụng mã vào giỏ hàng (`POST /api/coupons/apply`).

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [coupons.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/coupons.controller.js) | Điều hướng request Admin/User, xử lý kiểm tra và ghi nhận lịch sử dùng mã giảm giá. |
| **Routes** | [coupons.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/coupons.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo API endpoints quản trị (`authAdmin`) và API mua sắm (`authUser`). |
| **Models** | `server/src/models/coupon.model.js` | Schema định nghĩa Coupon (`code`, `type`, `value`, `minOrderValue`, `maxDiscount`, `startAt`, `endAt`, `usedCount`...). |
| | `server/src/models/couponUsage.model.js` | Schema lưu vết lịch sử dùng mã (`couponId`, `userId`, `orderId`, `discountAmount`). |
| **Services** | `server/src/services/couponService.js` | Service lõi tính toán mức giảm giá, validate điều kiện rào cản và tính lại tổng tiền giỏ hàng (`validateCouponForCart`, `computeDiscount`). |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Tạo & Quản lý mã giảm giá (Admin)
1. **Chuẩn hóa mã Code**: Tên mã được viết hoa toàn bộ và loại bỏ khoảng trắng thừa (`normalizeCode`).
2. **Quy định điều kiện**:
   - `type`: Giảm theo phần trăm (`PERCENT`) hoặc giảm số tiền cố định (`FIXED`).
   - `startAt` & `endAt`: Bắt buộc `startAt <= endAt`.
   - `minOrderValue`: Giá trị đơn hàng tối thiểu để áp dụng mã.
   - `maxDiscount`: Số tiền giảm tối đa (áp dụng cho loại `PERCENT`).
   - `totalUsageLimit` / `perUserUsageLimit`: Giới hạn tổng số lượt dùng toàn hệ thống / số lượt dùng của mỗi tài khoản.
3. **Quét tự động vô hiệu hóa**: Khi Admin hoặc User lấy danh sách mã, hệ thống tự động chạy `modelCoupon.updateMany({ status: 'ACTIVE', endAt: { $lt: new Date() } }, { $set: { status: 'INACTIVE' } })` để khóa các mã đã hết hạn.

---

### 3.2. Kiểm tra & Áp dụng Coupon vào Giỏ hàng (`applyCoupon`)

```text
User input code -> Validate Cart -> Check Status & Expiry -> Check Min Order -> Check Usage Limit -> Compute Discount -> Update Cart
```

1. **Xác thực mã Coupon (`validateCouponForCart`)**:
   - Kiểm tra mã tồn tại & `status === 'ACTIVE'`.
   - Kiểm tra thời gian: `startAt <= now <= endAt`.
   - Kiểm tra điều kiện đơn hàng: `cartTotal >= minOrderValue`.
   - Kiểm tra giới hạn tổng lượt dùng: `usedCount < totalUsageLimit`.
   - Kiểm tra số lần user đã dùng: Đếm số lượng document trong `couponUsage` theo `couponId` + `userId`. Nếu `>= perUserUsageLimit`, từ chối áp dụng.
2. **Tính toán số tiền giảm (`computeDiscount`)**:
   - Loại `PERCENT`: `discount = Math.floor(cartTotal * (value / 100))`. Nếu có `maxDiscount`, lấy `Math.min(discount, maxDiscount)`.
   - Loại `FIXED`: `discount = value`.
   - Đảm bảo số tiền giảm không vượt quá tổng giá trị đơn hàng (`discount <= cartTotal`).
3. **Cập nhật Giỏ hàng**: Lưu `couponId`, `couponCode`, `discountAmount` và `totalPriceAfterDiscount` vào `cart`.

---

### 3.3. Ghi nhận khi đặt hàng thành công (`recordCouponUsage`)
- Được gọi từ service thanh toán ([payments.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/payments.controller.js)) khi đơn hàng tạo thành công:
  1. Tạo document mới trong `modelCouponUsage` lưu `couponId`, `userId`, `orderId`, `discountAmount`.
  2. Tăng số lượt đã sử dụng của coupon: `modelCoupon.updateOne({ _id: couponId }, { $inc: { usedCount: 1 } })`.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request 
   │
   ▼
[routes/coupons.routes.js] ──(authUser / authAdmin)──► [controllers/coupons.controller.js]
                                                                    │
                                       ┌────────────────────────────┴────────────────────────────┐
                                       ▼                                                         ▼
                           [services/couponService.js]                                 [models/coupon.model]
                         (Validate & Compute Discount)                                 [models/couponUsage.model]
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/admin/coupons` | `authAdmin` | Body: details (code, type, value, startAt, endAt...) | Coupon mới tạo (Status 201) |
| `GET` | `/api/admin/coupons` | `authAdmin` | Query: `code`, `status` | Danh sách mã giảm giá cho Admin |
| `GET` | `/api/admin/coupons/detail` | `authAdmin` | Query: `id` | Chi tiết 1 mã giảm giá |
| `PUT` | `/api/admin/coupons` | `authAdmin` | Body: `id`, payload | Coupon sau khi chỉnh sửa |
| `PATCH` | `/api/admin/coupons/status` | `authAdmin` | Body: `id`, `status` | Coupon sau khi cập nhật trạng thái |
| `DELETE` | `/api/admin/coupons` | `authAdmin` | Query: `id` | Mã giảm giá đã xóa |
| `GET` | `/api/coupons` | *(Public)* | Không | Danh sách mã giảm giá ACTIVE đang trong thời hạn |
| `POST` | `/api/coupons/validate` | `authUser` | Body: `code` | Kết quả preview mức giảm tiền |
| `POST` | `/api/coupons/apply` | `authUser` | Body: `code` | Áp dụng coupon vào giỏ hàng |
| `POST` | `/api/coupons/remove` | `authUser` | Không | Hủy bỏ coupon khỏi giỏ hàng |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!IMPORTANT]
> **Tự động hủy áp dụng Coupon khi sửa Giỏ hàng**
> Mỗi khi người dùng thêm/sửa/xóa sản phẩm trong giỏ hàng ([cart.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/cart.controller.js)), hệ thống đều gọi `recalculateCartTotals`. Nếu sau khi chỉnh sửa, tổng tiền giỏ hàng bị giảm xuống dưới `minOrderValue` của Coupon, Coupon sẽ tự động bị gỡ bỏ khỏi giỏ hàng.

> [!NOTE]
> **Cơ chế ghi nhận lượt dùng (Usage Record)**
> Việc áp dụng coupon vào giỏ hàng (`applyCoupon`) **chưa** ghi nhận tăng `usedCount`. `usedCount` chỉ chính thức được tăng lên trong DB khi đơn hàng được thanh toán/tạo thành công thông qua hàm `recordCouponUsage`.

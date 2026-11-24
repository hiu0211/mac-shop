# Context Module: Payments (Thanh toán, Đơn hàng & Đánh giá)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Payments** trong hệ thống `mac-shop`, dựa trên file chính [payments.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/payments.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Payments** là trung tâm quản lý giao dịch thanh toán và đơn hàng của hệ thống `mac-shop`:
- Phương thức Thanh toán: Hỗ trợ COD (Thanh toán khi nhận hàng) và Cổng thanh toán VNPay Sandbox (`checkPaymentVnpay`).
- Vòng đời Đơn hàng (`statusOrder`): Quản lý chuyển trạng thái đơn hàng (`pending` -> `completed` -> `shipping` -> `delivered` hoặc `cancelled`).
- Tích hợp Đơn hàng & Hạng VIP: Tự động cộng dồn doanh số khi đơn hàng chuyển thành `delivered` để nâng hạng VIP (`updateCustomerTier`), hoặc trừ lại doanh số nếu hủy/đổi trạng thái (`revertCustomerTier`).
- Mua lại đơn hàng đã hủy (`reorder`): Đưa lại danh sách sản phẩm của đơn đã hủy vào giỏ hàng và kiểm tra kho.
- Trao đổi/Hỗ trợ đơn hàng (`contactMessages`): Tính năng chat/trao đổi trực tiếp giữa khách hàng và Admin trên từng đơn hàng.
- Đánh giá sản phẩm từ đơn hàng (`createOrderReview`): Người dùng đánh giá sao & nhận xét cho sản phẩm đã mua thành công (`delivered`); Admin quản lý và phản hồi đánh giá (`replyProductReviewByAdmin`).
- Tạo tài khoản từ Đơn hàng Guest (`createUserFromOrder`): Admin chủ động chuyển thông tin người mua từ đơn guest thành tài khoản hệ thống và gửi email mật khẩu ngẫu nhiên.

### Các Actor liên quan
- **Guest / Registered User**: Thực hiện đặt hàng COD/VNPay, xem lịch sử đơn hàng, gửi tin nhắn hỗ trợ đơn hàng, hủy đơn chờ xác nhận, đánh giá sản phẩm đã nhận.
- **Admin**: Quản lý danh sách đơn hàng toàn hệ thống, cập nhật trạng thái đơn, xóa đơn đã hủy, phản hồi tin nhắn hỗ trợ, duyệt/xóa đánh giá và tạo tài khoản từ đơn hàng.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [payments.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/payments.controller.js) | Xử lý thanh toán COD/VNPay, tạo đơn, thay đổi trạng thái, tích hợp VIP/FlashSale/Coupon, hỗ trợ chat và review. |
| **Routes** | [payments.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/payments.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo toàn bộ API thanh toán, đơn hàng, chat hỗ trợ, đánh giá sản phẩm và các middleware auth tương ứng. |
| **Models** | `server/src/models/payments.model.js` | Schema Mongoose đơn hàng (`userId`, `products`, `address`, `phone`, `totalPrice`, `statusOrder`, `contactMessages`, `productReviews`...). |
| | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Schema sản phẩm dùng để ghi nhận đánh giá (`reviews`) và kiểm tra giá/ảnh. |
| | `server/src/models/users.model.js` | Schema người dùng lưu thông tin VIP và tài khoản liên kết. |
| **Services** | [flashSaleService.js](file:///e:/React%20+%20Node/mac-shop/server/src/services/flashSaleService.js) | Cộng/trừ `soldQuantity` Flash Sale (`incrementFlashSaleSoldQuantity`). |
| | `server/src/services/couponService.js` | Ghi nhận lượt dùng Coupon (`recordCouponUsage`) hoặc hoàn lại khi xóa đơn. |
| | `server/src/services/vipTierService.js` | Nâng/hạ hạng VIP theo doanh số tích lũy đơn hàng. |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Luồng Thanh toán & Khởi tạo Đơn hàng (`payment`)
```text
Select COD / VNPay -> Verify Cart & Info -> Compute VIP Discount & Coupon -> Create Payment Doc -> Update FlashSale & Coupon Usage -> Clear Cart / Redirect Gateway
```

1. **Khách chọn phương thức thanh toán**:
   - Kiểm tra giỏ hàng `findCart` và địa chỉ/SĐT/email nhận hàng.
2. **Tính toán tổng tiền**:
   - Trừ chiết khấu hạng VIP hiện tại (`vipDiscountAmount`).
   - Áp dụng mã Coupon nếu có (`validateCouponForCart`).
3. **Xử lý theo phương thức**:
   - **Nếu COD**: 
     - Snapshot toàn bộ thông tin sản phẩm (tên, màu sắc, hình ảnh, đơn giá tại thời điểm mua).
     - Tạo bản ghi `modelPayments` với `statusOrder: 'pending'`.
     - Gọi `incrementFlashSaleSoldQuantity` tăng lượt bán Flash Sale (nếu có).
     - Ghi nhận lượt dùng Coupon qua `recordCouponUsage`.
     - Xóa giỏ hàng `findCart.deleteOne()`.
   - **Nếu VNPAY**:
     - Khởi tạo SDK `VNPay` với `tmnCode` & `secureSecret`.
     - Tạo URL chuyển hướng thanh toán VNPAY (`buildPaymentUrl`).
     - Khi VNPay callback thành công (`vnp_ResponseCode === "00"`): Khởi tạo `modelPayments`, ghi nhận FlashSale/Coupon và xóa giỏ hàng.

---

### 3.2. Cập nhật Trạng thái Đơn hàng & Tích lũy Hạng VIP (`updateStatusOrder`)
Trạng thái đơn gồm: `pending` -> `completed` -> `shipping` -> `delivered` (hoặc `cancelled`).

1. **Khi đơn chuyển thành `delivered` (Đã giao thành công)**:
   - Hệ thống tự động gọi `updateCustomerTier(userId, orderId)`.
   - *Rule nghiệp vụ*: Cộng doanh số đơn vào `yearlySpending` của User và nâng hạng VIP nếu đạt mốc mới.
2. **Khi đơn chuyển khỏi `delivered` hoặc bị `cancelled` (Hủy đơn)**:
   - Nếu đơn trước đó đã được tính điểm VIP (`tierCounted: true`), gọi `revertCustomerTier` để trừ bớt doanh số và hạ hạng VIP tương ứng.
   - Nếu bị hủy (`cancelled`), tự động gọi `decrementFlashSaleSoldQuantity` để hoàn trả lượt bán Flash Sale.

---

### 3.3. Đánh giá Sản phẩm từ Đơn hàng (`createOrderReview`)
1. **Ràng buộc nghiệp vụ**:
   - Chỉ cho phép đánh giá đơn hàng đã giao thành công (`statusOrder === 'delivered'`).
   - Sản phẩm đánh giá phải nằm trong mảng `products` của đơn hàng đó.
   - Mỗi sản phẩm trong một đơn hàng **chỉ được đánh giá 1 lần** (`alreadyReviewed`).
2. **Ghi nhận song song (Dual Storage)**:
   - Lưu vết đánh giá vào `order.productReviews`.
   - Đồng thời đẩy đánh giá vào mảng `product.reviews` trong `modelProduct` để hiển thị công khai ở trang chi tiết sản phẩm.

---

### 3.4. Chat & Trao đổi trên Đơn hàng (`contactMessages`)
- Cho phép Khách hàng và Admin gửi tin nhắn trao đổi (hỏi về phí ship, thời gian giao hàng...).
- Mọi tin nhắn được lưu trực tiếp vào mảng `contactMessages` thuộc bản ghi `modelPayments`.
- *Quyền hạn*: Mỗi bên chỉ được phép xóa tin nhắn do chính mình gửi (`senderId === req.user.id`).

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request
   │
   ▼
[routes/payments.routes.js] ──(authUser / authAdmin)──► [controllers/payments.controller.js]
                                                                     │
          ┌───────────────────────────┬──────────────────────────────┼──────────────────────────────┐
          ▼                           ▼                              ▼                              ▼
[models/payments.model]    [models/products.model]        [services/vipTierService]      [services/couponService]
  (Order DB Operations)    (Snapshot & Reviews)           (Update Customer VIP)          (Record Coupon Usage)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/payment` | `authUser` | Body: `typePayment` (`COD`/`VNPAY`) | Tạo đơn COD hoặc URL VNPay |
| `GET` | `/api/check-payment-vnpay` | *(Public)* | Query: `vnp_ResponseCode`, `vnp_OrderInfo` | Redirect trang kết quả thanh toán |
| `GET` | `/api/get-history-order` | `authUser`, `requireRegisteredUser` | Token Cookie | Lịch sử mua hàng của người dùng |
| `GET` | `/api/get-one-payment` | *(Public)* | Query: `id` | Chi tiết 1 đơn hàng + sản phẩm snapshot |
| `POST` | `/api/update-status-order` | `authAdmin` | Body: `orderId`, `statusOrder` | Cập nhật trạng thái đơn + Xếp hạng VIP |
| `POST` | `/api/cancel-order` | `authUser`, `requireRegisteredUser` | Body: `orderId` | Hủy đơn hàng (pending/completed) |
| `POST` | `/api/reorder` | `authUser`, `requireRegisteredUser` | Body: `orderId` | Mua lại đơn đã hủy -> Đẩy vào giỏ hàng |
| `POST` | `/api/review-order-product` | `authUser`, `requireRegisteredUser` | Body: `orderId`, `productId`, `rating`, `comment` | Gửi đánh giá sản phẩm |
| `GET` | `/api/admin/reviews` | `authAdmin` | Không | Lấy tất cả đánh giá sản phẩm cho Admin |
| `POST` | `/api/admin/reviews/reply` | `authAdmin` | Body: `productId`, `reviewId`, `message` | Admin phản hồi đánh giá |
| `GET` | `/api/get-order-admin` | `authAdmin` | Query: `statusOrder` | Danh sách đơn hàng toàn hệ thống |
| `POST` | `/api/create-user-from-order`| `authAdmin` | Body: `orderId` | Tạo tài khoản mới từ thông tin đơn guest |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!IMPORTANT]
> **Snapshot Dữ liệu tại Thời điểm Mua (Price & Color Snapshot)**
> Mọi thông tin sản phẩm (đơn giá, tên màu, ảnh màu) được đóng gói cố định vào bản ghi `modelPayments.products`. Ngay cả khi giá sản phẩm hoặc ảnh sản phẩm trong tương lai có bị Admin sửa/xóa, thông tin trong đơn hàng đã tạo vẫn được giữ nguyên vẹn.

> [!WARNING]
> **Xóa Đơn hàng đã Hủy bởi Admin (`deleteOrderByAdmin`)**
> Khi Admin thực hiện xóa đơn hàng đã hủy, hệ thống chủ động gọi `rollbackCouponUsageByOrder` để giảm `usedCount` của mã Coupon tương ứng trong DB, tránh lãng phí lượt dùng mã của hệ thống.

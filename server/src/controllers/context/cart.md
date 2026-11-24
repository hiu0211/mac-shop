# Context Module: Cart (Giỏ hàng & Thanh toán nháp)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Cart** trong hệ thống `mac-shop`, dựa trên file chính [cart.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/cart.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Cart** chịu trách nhiệm quản lý giỏ hàng của người dùng (cả User đã đăng nhập và Guest xem bằng cookie session):
- Thêm sản phẩm vào giỏ hàng (`addToCart`): Xử lý biến thể màu sắc, kiểm tra tồn kho (`stock`), tự động trừ tồn kho tạm thời và tính toán tổng tiền theo snapshot giá thực tế (bao gồm Flash Sale nếu có).
- Xem giỏ hàng (`getCart`): Đồng bộ giá tức thời với sản phẩm/Flash Sale hiện tại, áp dụng mã giảm giá Coupon, và tự động **tính chiết khấu hạng thành viên VIP** (VIP Tier discount).
- Điều chỉnh số lượng (`updateQuantity`): Tăng/giảm số lượng từng món hàng, hoàn lại hoặc trừ thêm tồn kho sản phẩm tương ứng.
- Xóa sản phẩm khỏi giỏ (`deleteProductCart`): Xóa 1 món hàng theo biến thể màu sắc và hoàn trả số lượng vào tồn kho sản phẩm.
- Cập nhật thông tin giao hàng (`updateInfoUserCart`): Lưu tên, SĐT, địa chỉ, email nhận hàng của người dùng vào giỏ hàng trước khi thanh toán.

### Các Actor liên quan
- **Guest (Khách vãng lai)**: Hệ thống sinh ngẫu nhiên `guestId` lưu trong cookie `guestId`. Guest vẫn thêm, sửa, xóa giỏ hàng bình thường.
- **Registered User (Thành viên đã đăng nhập)**: Sở hữu giỏ hàng liên kết theo `userId`. Được hưởng thêm **ưu đãi giảm giá VIP Tier** tùy thuộc vào hạng thành viên trong năm.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [cart.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/cart.controller.js) | Logic thêm/sửa/xóa cart, xử lý biến thể màu sắc, trừ/hoàn stock DB, tính tổng tiền kết hợp Flash Sale và VIP Tier. |
| **Routes** | [cart.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/cart.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo các API giỏ hàng, tất cả đều qua middleware `authUser`. |
| **Models** | `server/src/models/cart.model.js` | Schema Mongoose giỏ hàng (`userId`, mảng `product`, `totalPrice`, `couponCode`, `fullName`, `address`...). |
| | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Schema sản phẩm dùng để lấy giá, ảnh, kiểm tra và giữ `stock`. |
| | `server/src/models/users.model.js` | Schema người dùng chứa `vipTier` và thông tin cá nhân. |
| **Services** | `server/src/services/couponService.js` | Service `recalculateCartTotals` hỗ trợ tính lại tiền giảm giá từ Coupon. |
| | [flashSaleService.js](file:///e:/React%20+%20Node/mac-shop/server/src/services/flashSaleService.js) | Service lấy giá Flash Sale nếu đang trong thời gian diễn ra. |
| | `server/src/services/vipTierService.js` | Service tính tỉ lệ giảm giá theo hạng VIP (`ensureCurrentYearUserTier`, `getDiscountRateByTier`). |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Thêm sản phẩm vào giỏ hàng (`addToCart`)
1. **Input**: `productId`, `quantity`, `selectedColorKey`. Người dùng lấy từ `req.user.id` (User ObjectId hoặc `guestId`).
2. **Kiểm tra Sản phẩm & Flash Sale**:
   - Tra cứu sản phẩm theo ID. Lấy giá Flash Sale nếu đang có chương trình diễn ra.
3. **Xác định biến thể màu & Đơn giá (`resolveColorSnapshotForCart`)**:
   - Nếu sản phẩm có danh sách `colorOptions`, bắt buộc client phải chọn màu hợp lệ (`selectedColorKey`).
   - Đơn giá gốc (`unitPrice`) = Giá của màu đã chọn (hoặc giá gốc sản phẩm).
   - Đơn giá sau giảm (`finalUnitPrice`) = Giá Flash Sale (nếu có) > Giá giảm theo % discount > Giá gốc.
4. **Quản lý Giữ Tồn Kho (Stock Management Rule)**:
   - *Rule nghiệp vụ quan trọng*: Ngay khi người dùng thêm sản phẩm vào giỏ hàng, hệ thống thực hiện **trừ kho ngay lập tức** trong DB: `modelProduct.updateOne({ _id: productId }, { $inc: { stock: -quantity } })`.
   - Nếu kho không đủ (`quantity > product.stock`), lập tức báo lỗi `BadRequestError("Số lượng trong kho không đủ")`.
5. **Cập nhật Cart Collection**:
   - Nếu chưa có giỏ hàng: Tạo mới document `modelCart`.
   - Nếu đã có giỏ hàng: Kiểm tra item có cùng `productId` và `selectedColorKey`. Nếu trùng thì cộng dồn `quantity`, nếu khác biến thể thì thêm item mới vào mảng `product`.
   - Tự động gọi `recalculateCartTotals` để tính lại tổng tiền.

---

### 3.2. Lấy giỏ hàng & Tính ưu đãi VIP (`getCart`)
1. Truy vấn `modelCart.findOne({ userId })`. Nếu không có giỏ hàng, trả về mảng rỗng.
2. **Dynamic Price Sync**: Duyệt qua từng item trong giỏ hàng, tìm lại `Product` tươi từ DB.
   - Nếu sản phẩm đã bị xóa khỏi DB, tự động loại bỏ item đó khỏi giỏ hàng.
   - Nếu giá sản phẩm hoặc giá Flash Sale thay đổi, cập nhật lại `unitPrice` và `finalUnitPrice` trên từng dòng sản phẩm.
3. **Tính toán chiết khấu VIP Tier (`vipTierService`)**:
   - Kiểm tra và cập nhật hạng VIP hiện tại của user theo doanh số tích lũy (`ensureCurrentYearUserTier`).
   - Lấy tỷ lệ giảm giá VIP (`vipDiscountRate` %).
   - Tính `vipDiscountAmount = Math.floor((totalPrice * vipDiscountRate) / 100)`.
   - Tổng tiền giảm giá = `vipDiscountAmount` + `couponDiscountAmount`.
   - `totalPriceAfterDiscount` = `Math.max(0, totalPrice - totalDiscountAmount)`.

---

### 3.3. Cập nhật số lượng item (`updateQuantity`)
1. **Input**: `productId`, `quantity` mới, `selectedColorKey`.
2. Tìm món hàng tương ứng trong giỏ theo `productId` và `selectedColorKey`.
3. **Tính độ lệch số lượng (`quantityDiff = newQuantity - currentQuantity`)**:
   - Nếu `quantityDiff > 0` (tăng số lượng): Kiểm tra xem kho còn đủ `quantityDiff` sản phẩm không. Nếu đủ, trừ kho thêm `quantityDiff`.
   - Nếu `quantityDiff < 0` (giảm số lượng): Hoàn lại kho `|quantityDiff|` sản phẩm.
4. Cập nhật lại tổng tiền giỏ hàng và lưu DB.

---

### 3.4. Xóa sản phẩm khỏi giỏ (`deleteProductCart`)
1. Tìm sản phẩm theo `productId` và `selectedColorKey`.
2. Lấy lại `removedQuantity = item.quantity`.
3. Xóa item khỏi mảng `cart.product`. Trừ tổng tiền `totalPrice`.
4. **Hoàn tồn kho**: Chạy `modelProduct.updateOne({ _id: productId }, { $inc: { stock: removedQuantity } })` để trả lại số lượng tồn kho cho cửa hàng.

---

### 3.5. Cập nhật thông tin nhận hàng (`updateInfoUserCart`)
1. Client gửi `fullName`, `phone`, `address`, `email`.
2. Validate định dạng Email và kiểm tra xem Email này đã thuộc về tài khoản đăng ký khác chưa (`checkEmailExists`).
3. Lưu thông tin vào giỏ hàng để phục vụ luồng Checkout tạo đơn hàng tiếp theo.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request (với Cookie token/guestId)
   │
   ▼
[routes/cart.routes.js] ──(authUser Middleware)──► [controllers/cart.controller.js]
                                                           │
          ┌────────────────────────────────────────────────┼────────────────────────────────────────────────┐
          ▼                                                ▼                                                ▼
[models/cart.model]                              [models/products.model]                           [services/vipTierService]
(Cart CRUD)                                     ($inc Stock / Price check)                       (Calculate VIP Discount)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/add-to-cart` | `authUser` | Body: `productId`, `quantity`, `selectedColorKey` | Cart mới/Cập nhật (Đã giữ stock) |
| `GET` | `/api/get-cart` | `authUser` | Header/Cookie: auth/guest | Cart data đầy đủ (Dynamic Price + VIP Tier + Coupon) |
| `DELETE` | `/api/delete-cart` | `authUser` | Query: `productId`, `selectedColorKey` | Cart sau xóa + Hoàn trả stock |
| `PUT` | `/api/update-quantity-cart` | `authUser` | Body: `productId`, `quantity`, `selectedColorKey` | Cart sau chỉnh số lượng |
| `POST` | `/api/update-info-user-cart` | `authUser` | Body: `fullName`, `phone`, `address`, `email` | Cart chứa thông tin giao hàng |
| `GET` | `/api/check-email-exists` | `authUser` | Query: `email` | `{ exists: boolean }` |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!WARNING]
> **Cơ chế giữ Hàng trong Kho (`Stock Reservation`)**
> Hệ thống áp dụng cơ chế **trừ stock ngay khi cho vào giỏ**. Nếu người dùng thêm vào giỏ nhưng không checkout (bỏ giỏ hàng), số lượng tồn kho vẫn bị giữ nguyên cho tới khi giỏ hàng bị xóa. Nếu muốn tránh giữ kho lâu, cần triển khai cron job tự động dọn dẹp các cart quá hạn để hoàn lại stock.

> [!IMPORTANT]
> **Đơn giá hai mức (`unitPrice` vs `finalUnitPrice`)**
> Mỗi dòng sản phẩm trong Cart lưu 2 mức giá snapshot:
> - `unitPrice`: Giá niêm yết của biến thể màu/sản phẩm.
> - `finalUnitPrice`: Giá thực tế mua (sau khi áp dụng Flash Sale hoặc % discount của sản phẩm).
> Giảm giá VIP và Coupon sẽ được trừ bổ sung trên tổng số tiền `totalPrice` (tính từ `finalUnitPrice`).

> [!NOTE]
> **Tích hợp Hạng thành viên VIP**
> `getCart` tự động gọi `vipTierService` để tính thêm phần tiền giảm giá VIP dựa vào doanh số tích lũy của `userId`. Cần lưu ý Guest (`isGuest = true`) sẽ không có giảm giá VIP (`vipTier: "none"`).

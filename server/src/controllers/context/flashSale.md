# Context Module: FlashSale (Giờ vàng giảm giá)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **FlashSale** trong hệ thống `mac-shop`, dựa trên file chính [flashSale.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/flashSale.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **FlashSale** quản lý các chương trình khuyến mãi theo khung giờ nhất định cho sản phẩm cụ thể:
- Quản lý chiến dịch Flash Sale (Admin CRUD): Thiết lập sản phẩm áp dụng (`product`), mức giá Flash Sale (`flashSalePrice`), số lượng sản phẩm mở bán (`quantity`), khung thời gian (`startDate` -> `endDate`) và trạng thái `isActive`.
- Ngăn ngừa trùng lặp khung giờ (Overlapping Check): Chặn không cho phép một sản phẩm có hai chương trình Flash Sale cùng hoạt động bị chồng chéo thời gian.
- Hiển thị công khai các Flash Sale đang diễn ra (`getActiveFlashSales`): Cung cấp danh sách chiến dịch khả dụng cho trang chủ và các trang sự kiện.
- Tự động trừ / hoàn số lượng đã bán (`soldQuantity`): Tương tác với service thanh toán/đơn hàng khi sản phẩm Flash Sale được mua hoặc hủy mua.

### Các Actor liên quan
- **Admin**: Khởi tạo, cập nhật, xóa và theo dõi danh sách tất cả các đợt Flash Sale qua các API `/api/admin/flash-sales*`.
- **Customer / Guest**: Xem các đợt Flash Sale đang active (`GET /api/flash-sales/active`) và nhận mức giá ưu đãi khi xem chi tiết/thêm sản phẩm vào giỏ.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [flashSale.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/flashSale.controller.js) | Điều hướng và kiểm tra logic tạo/sửa Flash Sale, chống trùng khung giờ, lấy danh sách active. |
| **Routes** | [flashSale.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/flashSale.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo API endpoints quản trị (`authAdmin`) và API công khai (`/api/flash-sales/active`). |
| **Models** | `server/src/models/flashSale.model.js` | Schema Mongoose định nghĩa collection `flashSale` (`product`, `flashSalePrice`, `quantity`, `soldQuantity`, `startDate`, `endDate`, `isActive`). |
| | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Schema sản phẩm tham chiếu bởi Flash Sale. |
| **Services** | [flashSaleService.js](file:///e:/React%20+%20Node/mac-shop/server/src/services/flashSaleService.js) | Service hỗ trợ kiểm tra active Flash Sale cho 1 sản phẩm (`getActiveFlashSaleForProduct`) và cập nhật `soldQuantity`. |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Khởi tạo & Cập nhật Flash Sale (Admin)
1. **Input**: `productId`, `flashSalePrice`, `quantity`, `startDate`, `endDate`, `isActive`.
2. **Validate cơ bản**:
   - `flashSalePrice` > 0 và `quantity` > 0.
   - `startDate < endDate`.
   - Kiểm tra sản phẩm tồn tại trong DB.
3. **Kiểm tra Trùng lặp Khung giờ (Overlapping Rule)**:
   - Tra cứu DB xem đã có bản ghi nào chứa: `product === productId`, `isActive === true`, và khoảng thời gian giao nhau: `startDate <= end AND endDate >= start`.
   - *Rule nghiệp vụ*: Một sản phẩm không thể tham gia 2 chương trình Flash Sale song song cùng lúc. Nếu trùng, báo lỗi `BadRequestError("Đã có Flash Sale khác hoạt động cho sản phẩm này...")`.
4. **Lưu DB**: Lưu chiến dịch Flash Sale với `soldQuantity = 0`.

---

### 3.2. Tra cứu Flash Sale khả dụng (`getActiveFlashSales`)
1. Điều kiện active:
   - `isActive: true`.
   - Thời gian hiện tại nằm trong khung: `startDate <= now <= endDate`.
   - Số lượng đã bán chưa vượt quá tổng mở bán: `soldQuantity < quantity` (sử dụng `$expr: { $lt: ["$soldQuantity", "$quantity"] }`).
2. Sắp xếp: Ưu tiên các Flash Sale **sắp hết hạn trước** lên đầu (`sort({ endDate: 1 })`).
3. Populate đầy đủ thông tin sản phẩm (`populate('product')`) để trả về Frontend render card Flash Sale.

---

### 3.3. Tích hợp với Cart & Order
- Trong [products.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/products.controller.js) và [cart.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/cart.controller.js):
  - Gọi `getActiveFlashSaleForProduct(productId)` để lấy giá `flashSalePrice`. Nếu có Flash Sale active, giá mua của sản phẩm sẽ ưu tiên lấy theo `flashSalePrice`.
- Trong [payments.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/payments.controller.js):
  - Khi đơn hàng hoàn tất: Gọi `incrementFlashSaleSoldQuantity(productId, quantity)` để cộng thêm vào `soldQuantity`.
  - Khi đơn hàng bị hủy: Gọi `decrementFlashSaleSoldQuantity(productId, quantity)` để trừ bớt `soldQuantity`.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request 
   │
   ▼
[routes/flashSale.routes.js] ──(authAdmin if Admin)──► [controllers/flashSale.controller.js]
                                                                  │
                                      ┌───────────────────────────┴───────────────────────────┐
                                      ▼                                                       ▼
                          [models/flashSale.model]                                [models/products.model]
                         (Overlap check & CRUD)                                    (Populate Product)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/admin/flash-sales` | `authAdmin` | Body: product, flashSalePrice, quantity, dates | Flash Sale mới tạo (Status 201) |
| `GET` | `/api/admin/flash-sales` | `authAdmin` | Không | Danh sách tất cả Flash Sale (kèm product) |
| `PUT` | `/api/admin/flash-sales` | `authAdmin` | Body: `id`, updated fields | Flash Sale sau cập nhật |
| `DELETE` | `/api/admin/flash-sales` | `authAdmin` | Query: `id` | Flash Sale bị xóa |
| `GET` | `/api/flash-sales/active` | *(Public)* | Không | Danh sách Flash Sale đang diễn ra |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!IMPORTANT]
> **Thứ tự ưu tiên Giá sản phẩm**
> Mức giá áp dụng khi khách hàng xem hoặc thêm vào giỏ hàng được ưu tiên theo thứ tự:
> `Flash Sale Price (nếu active & chưa cháy hàng)` > `Discount Percentage Price (% giảm giá)` > `Original Base Price (Giá gốc)`.

> [!NOTE]
> **Kiểm tra Overlap khi Update**
> Khi Admin cập nhật ngày bắt đầu/kết thúc hoặc chuyển `isActive: true` của một Flash Sale cũ, controller sẽ loại trừ bản ghi hiện tại (`_id: { $ne: id }`) và chạy lại validation trùng khung giờ để đảm bảo không vi phạm ràng buộc.

# Context Module: Wishlist (Sản phẩm yêu thích)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Wishlist** trong hệ thống `mac-shop`, dựa trên file chính [wishlist.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/wishlist.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Wishlist** cho phép người dùng đăng ký lưu giữ danh sách các sản phẩm yêu thích (danh sách quan tâm):
- Lưu trữ danh sách ID sản phẩm yêu thích trực tiếp trong tài khoản người dùng (`user.wishlist`).
- Thêm sản phẩm vào yêu thích (`addWishlist`): Kiểm tra sự tồn tại của sản phẩm và chặn thêm trùng lặp.
- Bỏ yêu thích (`removeWishlist`): Xóa ID sản phẩm ra khỏi danh sách yêu thích của tài khoản.
- Lấy danh sách sản phẩm yêu thích (`getWishlist`): Trả về mảng các ID sản phẩm đã lưu.

### Các Actor liên quan
- **Registered User (Người dùng đã đăng nhập)**: Chỉ dành cho các tài khoản đã đăng ký và đăng nhập thành công. Yêu cầu cả 2 middleware `authUser` và `requireRegisteredUser`. Guest không thể sử dụng tính năng này.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [wishlist.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/wishlist.controller.js) | Thực hiện đọc/ghi/xóa ID sản phẩm trong trường `wishlist` thuộc collection `User`. |
| **Routes** | [wishlist.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/wishlist.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo API endpoints danh sách yêu thích kèm middleware xác thực. |
| **Models** | `server/src/models/users.model.js` | Schema người dùng chứa mảng `wishlist: [{ type: Schema.Types.ObjectId, ref: 'product' }]`. |
| | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Schema sản phẩm dùng để validate ID sản phẩm trước khi lưu. |
| **Middleware** | [checkAuth.js](file:///e:/React%20+%20Node/mac-shop/server/src/auth/checkAuth.js) | `authUser` + `requireRegisteredUser`: Bắt buộc người dùng phải đăng nhập (từ chối Guest session). |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Thêm vào danh sách yêu thích (`addWishlist`)
1. **Input**: `productId` từ request body. User ID từ `req.user.id`.
2. **Validate**:
   - Kiểm tra `productId` có đúng cấu trúc ObjectId hay không.
   - Kiểm tra sản phẩm có tồn tại trong `modelProduct` hay không. Nếu không, ném lỗi `BadRequestError("Không tìm thấy sản phẩm")`.
3. **Kiểm tra trùng lặp & Lưu DB**:
   - Kiểm tra ID đã có trong mảng `user.wishlist` chưa (`user.wishlist.some(...)`).
   - Nếu chưa có, đẩy `normalizedProductId` vào mảng `wishlist` và `await user.save()`.
4. **Output**: Trả về danh sách mảng chuỗi các Product ID đã cập nhật.

### 3.2. Bỏ khỏi danh sách yêu thích (`removeWishlist`)
1. **Input**: `productId` từ query parameter (`req.query.productId`).
2. **Validate**: Kiểm tra cấu trúc ObjectId của `productId`.
3. **Xóa khỏi DB**: Lọc bỏ `productId` tương ứng khỏi mảng `user.wishlist` bằng `filter(...)` và lưu `user.save()`.
4. **Output**: Trả về mảng các Product ID còn lại.

### 3.3. Lấy danh sách sản phẩm yêu thích (`getWishlist`)
1. Tìm thông tin User theo `req.user.id` và chỉ select duy nhất trường `wishlist`.
2. Chuyển đổi toàn bộ ObjectId thành mảng chuỗi String.
3. Trả về mảng danh sách ID sản phẩm cho Frontend.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request (với Cookie token)
   │
   ▼
[routes/wishlist.routes.js] ──(authUser + requireRegisteredUser)──► [controllers/wishlist.controller.js]
                                                                                   │
                                                     ┌─────────────────────────────┴─────────────────────────────┐
                                                     ▼                                                           ▼
                                         [models/users.model]                                         [models/products.model]
                                        (Read/Update wishlist)                                       (Validate productId)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/wishlist` | `authUser`, `requireRegisteredUser` | Header/Cookie Token | Mảng danh sách Product ID yêu thích |
| `POST` | `/api/wishlist/add` | `authUser`, `requireRegisteredUser` | Body: `productId` | Mảng danh sách Product ID sau thêm |
| `DELETE` | `/api/wishlist/remove` | `authUser`, `requireRegisteredUser` | Query: `productId` | Mảng danh sách Product ID sau xóa |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!NOTE]
> **Yêu cầu Tài khoản Đăng ký**
> Cả 3 route wishlist đều có thêm middleware `requireRegisteredUser`. Khác với Cart (hỗ trợ Guest session), Wishlist yêu cầu người dùng phải đăng nhập chính thức. Nỗ lực truy cập từ Guest session sẽ nhận được lỗi `400 Bad Request ("Vui lòng đăng nhập")`.

> [!NOTE]
> **Lưu danh sách ID đơn giản**
> API `getWishlist` chỉ trả về mảng các chuỗi Product ID (`["id1", "id2"]`). Khi hiển thị giao diện danh sách yêu thích ở Frontend, client cần thực hiện thêm request lấy thông tin chi tiết sản phẩm hoặc Populate dữ liệu nếu hệ thống cập nhật thêm endpoint mới.

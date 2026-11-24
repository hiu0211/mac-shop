# Context Module: Brands (Hãng sản xuất / Thương hiệu)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Brands** trong hệ thống `mac-shop`, dựa trên file chính [brands.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/brands.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Brands** chịu trách nhiệm quản lý danh mục thương hiệu/hãng sản xuất (như Apple, Asus, Dell, Logitech...):
- Quản lý danh sách thương hiệu (CRUD): Tạo mới, cập nhật, xóa, thay đổi trạng thái ẩn/hiện (`isActive`).
- Đồng bộ tên thương hiệu trong sản phẩm: Khi Admin đổi tên một thương hiệu, hệ thống tự động cập nhật lại trường `brand` của tất cả các sản phẩm thuộc thương hiệu đó.
- Kiểm tra tính toàn vẹn dữ liệu: Ràng buộc không cho phép xóa thương hiệu nếu đang có sản phẩm thuộc thương hiệu đó trong cơ sở dữ liệu.

### Các Actor liên quan
- **Guest / Customer**: Xem danh sách các thương hiệu active (`GET /api/brands`).
- **Admin**: Quản lý toàn bộ danh sách thương hiệu (thêm, sửa, xóa, lấy danh sách cả active & inactive) qua các route `/api/admin/brands`.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [brands.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/brands.controller.js) | Xử lý logic nghiệp vụ tạo, sửa, xóa, lấy danh sách hãng sản xuất và đồng bộ tên hãng sang Product. |
| **Routes** | [brands.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/brands.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo API endpoints công khai và admin (sử dụng `authAdmin`). |
| **Models** | `server/src/models/brand.model.js` | Schema Mongoose định nghĩa bảng `brand` (name, slug, logo, description, isActive). |
| | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Schema sản phẩm liên kết với brand qua trường `brand` (String). |
| **Middleware** | [checkAuth.js](file:///e:/React%20+%20Node/mac-shop/server/src/auth/checkAuth.js) | Middleware `authAdmin` xác thực quyền quản trị viên cho các thao tác ghi. |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Tạo mới hãng sản xuất (`createBrand`)
1. **Input**: `name`, `description`, `logo`, `isActive` (mặc định `true`).
2. **Normalize & Slugify**: Tên được chuẩn hóa bỏ khoảng trắng thừa (`normalizeBrandName`). Tự động sinh `slug` bỏ dấu tiếng Việt và ký tự đặc biệt (`toSlug`).
3. **Kiểm tra trùng lặp**: Tra cứu `modelBrand.findOne({ slug })`. Nếu đã tồn tại thương hiệu cùng slug, ném lỗi `ConflictRequestError("Hãng sản xuất đã tồn tại")`.
4. **Lưu DB**: Khởi tạo document trong collection `brand` và trả về kết quả 201 `Created`.

### 3.2. Cập nhật hãng sản xuất (`updateBrand`)
1. **Input**: `id`, `name`, `description`, `logo`, `isActive`.
2. **Validate**: Kiểm tra sự tồn tại của `id` và tính hợp lệ của `name`/`slug`.
3. **Kiểm tra trùng slug**: Tra cứu brand khác (có `_id != id`) sở hữu cùng `slug`. Nếu trùng, báo lỗi conflict.
4. **Đồng bộ Tên thương hiệu sang sản phẩm (Cascading Update)**:
   - Nếu `name` thương hiệu bị thay đổi (`currentBrand.name !== normalizedName`), thực hiện `modelProduct.updateMany({ brand: currentBrand.name }, { $set: { brand: normalizedName } })`.
   - *Rule nghiệp vụ*: Vì `modelProduct` lưu tên thương hiệu dạng chuỗi String chứ không dùng ObjectId reference, việc này đảm bảo các sản phẩm cũ không bị mất liên kết thương hiệu.

### 3.3. Xóa hãng sản xuất (`deleteBrand`)
1. **Input**: Query parameter `id`.
2. **Kiểm tra liên kết sản phẩm (Integrity Check)**:
   - Tra cứu `modelProduct.exists({ brand: brand.name })`.
   - *Rule nghiệp vụ*: Nếu phát hiện vẫn còn sản phẩm gắn liền với tên hãng này, lập tức ném lỗi `BadRequestError("Không thể xóa hãng đang có sản phẩm")`. Chặn việc mồ côi dữ liệu sản phẩm.
3. **Xóa DB**: Thực hiện `modelBrand.findByIdAndDelete(id)`.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request
   │
   ▼
[routes/brands.routes.js] ──(authAdmin if Admin route)──► [controllers/brands.controller.js]
                                                                  │
                                      ┌───────────────────────────┴───────────────────────────┐
                                      ▼                                                       ▼
                             [models/brand.model]                                  [models/products.model]
                                 (CRUD Brand)                                      (Cascading update/check)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/brands` | *(Public)* | Query: `active` (`true`/`false`) | Mảng danh sách hãng sản xuất |
| `GET` | `/api/admin/brands` | `authAdmin` | Query: `active` | Danh sách tất cả hãng sản xuất cho Admin |
| `POST` | `/api/admin/brands` | `authAdmin` | Body: `name`, `description`, `logo`, `isActive` | Brand mới khởi tạo (Status 201) |
| `PUT` | `/api/admin/brands` | `authAdmin` | Body: `id`, `name`, `description`, `logo`, `isActive` | Brand sau cập nhật + Đồng bộ Product |
| `DELETE` | `/api/admin/brands` | `authAdmin` | Query: `id` | Brand bị xóa (nếu không có sản phẩm liên kết) |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!IMPORTANT]
> **Quan hệ Denormalized (`brand` name trong Product)**
> `Product` lưu thương hiệu bằng chuỗi chữ (`brand: String`) chứ không dùng `ObjectId` tham chiếu tới `Brand`. Vì vậy logic `updateBrand` bắt buộc phải chạy `updateMany` để đổi tên ở bảng `Product`. Nếu sau này chuyển `Product.brand` thành `Schema.Types.ObjectId`, cần cập nhật lại cả 2 controller `brands.controller.js` và `products.controller.js`.

> [!NOTE]
> **Ràng buộc Xóa (Delete Constraint)**
> `deleteBrand` từ chối xóa nếu có bất kỳ `Product` nào chứa `brand.name`. Để xóa được brand, Admin phải đổi tên brand của các sản phẩm đó sang brand khác hoặc xóa các sản phẩm đó trước.

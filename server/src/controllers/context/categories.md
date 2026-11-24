# Context Module: Categories (Danh mục sản phẩm)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Categories** trong hệ thống `mac-shop`, dựa trên file chính [categories.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/categories.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Categories** quản lý hệ thống phân loại danh mục sản phẩm (như Máy tính, Phụ kiện, Điện thoại...):
- Quản lý danh mục (CRUD): Tạo mới, chỉnh sửa, xóa, tìm kiếm, phân trang và thay đổi trạng thái ẩn/hiện (`isActive`).
- Thống kê sản phẩm theo danh mục: Đếm số lượng sản phẩm (`productCount`) thuộc từng danh mục để hiển thị trên bảng quản trị.
- Thống kê thương hiệu theo danh mục: Lấy danh sách các hãng sản xuất (`brands`) hiện có sản phẩm thuộc từng danh mục (phục vụ bộ lọc đa cấp ở client).
- Bảo vệ toàn vẹn dữ liệu: Ngăn chặn xóa các danh mục hiện đang có sản phẩm liên kết.

### Các Actor liên quan
- **Guest / Customer**: Lấy danh sách các danh mục đang hoạt động (`isActive: true`) thông qua `GET /api/categories`.
- **Admin**: Quản lý toàn bộ danh mục sản phẩm (thêm, sửa, xóa, phân trang tìm kiếm, thống kê số lượng sản phẩm) qua các API `/api/admin/categories/*`.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [categories.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/categories.controller.js) | Xử lý các thao tác CRUD danh mục, thống kê số lượng sản phẩm và danh sách hãng tương ứng. |
| **Routes** | [categories.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/categories.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo API công khai cho khách hàng và API cho Admin (gắn middleware `authAdmin`). |
| **Models** | [category.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/category.model.js) | Schema Mongoose định nghĩa collection `category` (name, slug, description, image, isActive). |
| | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Schema sản phẩm tham chiếu tới category qua trường `category` (`Schema.Types.ObjectId`). |
| **Middleware** | [checkAuth.js](file:///e:/React%20+%20Node/mac-shop/server/src/auth/checkAuth.js) | Middleware `authAdmin` kiểm tra quyền quản trị viên. |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Tạo mới danh mục (`create`)
1. **Input**: `name`, `description`, `image`, `isActive` (mặc định `true`).
2. **Normalize & Slugify**: Bỏ khoảng trắng thừa (`normalizeName`), tự động chuyển tên thành `slug` không dấu (`toSlug`).
3. **Kiểm tra trùng lặp**: Tra cứu `modelCategory.findOne({ slug })`. Nếu slug đã tồn tại, ném lỗi `ConflictRequestError("Danh mục đã tồn tại")`.
4. **Lưu DB**: Lưu document mới vào MongoDB và trả về HTTP status 201 `Created`.

### 3.2. Lấy danh sách danh mục phân trang & thống kê (`getAll` - Admin)
1. **Input**: Query params `page` (default 1), `limit` (default 10), `search` (tìm tương đối theo tên).
2. **Truy vấn DB**: Lấy danh sách danh mục theo query regex search, sắp xếp giảm dần theo thời gian tạo (`createdAt: -1`).
3. **Đếm số lượng sản phẩm (`productCount`)**: Với mỗi danh mục, chạy song song `modelProduct.countDocuments({ category: cat._id })` để tính tổng số lượng sản phẩm thuộc danh mục đó.

### 3.3. Lấy danh mục đang hoạt động + danh sách Brand (`getAllActive`)
1. Client truy vấn danh mục có `isActive: true`.
2. Hệ thống tìm tất cả các danh mục active, sắp xếp theo tên.
3. Đồng thời với mỗi danh mục, chạy `modelProduct.distinct("brand", { category: cat._id })` để lấy danh sách các thương hiệu có sản phẩm nằm trong danh mục này.
4. *Rule nghiệp vụ*: Giúp giao diện trang chủ/trang sản phẩm render menu đa cấp (Danh mục -> Các thương hiệu sẵn có).

### 3.4. Cập nhật danh mục (`update`)
1. **Input**: `req.params.id`, `name`, `description`, `image`, `isActive`.
2. **Validate**: Kiểm tra sự tồn tại của danh mục theo `id`, tính lại `slug` mới từ `name`.
3. **Kiểm tra trùng slug**: Tìm danh mục khác (`_id != id`) có cùng `slug`. Nếu trùng ném lỗi conflict.
4. **Cập nhật DB**: Cập nhật thông tin mới vào MongoDB bằng `findByIdAndUpdate`.

### 3.5. Xóa danh mục (`delete`)
1. **Input**: `req.params.id`.
2. **Kiểm tra ràng buộc liên kết**: Tra cứu `modelProduct.exists({ category: category._id })`.
3. *Rule nghiệp vụ*: Nếu danh mục vẫn chứa sản phẩm, chặn không cho xóa và ném lỗi `BadRequestError("Danh mục đang có sản phẩm, không thể xoá")`.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request
   │
   ▼
[routes/categories.routes.js] ──(authAdmin if Admin)──► [controllers/categories.controller.js]
                                                                  │
                                      ┌───────────────────────────┴───────────────────────────┐
                                      ▼                                                       ▼
                            [models/category.model]                                 [models/products.model]
                              (Category Operations)                                 (Count & Distinct Brand)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/categories` | *(Public)* | Không | Danh sách danh mục active + danh sách brands |
| `POST` | `/api/admin/categories` | `authAdmin` | Body: `name`, `description`, `image`, `isActive` | Category mới tạo (Status 201) |
| `GET` | `/api/admin/categories` | `authAdmin` | Query: `page`, `limit`, `search` | Danh sách category phân trang + productCount |
| `GET` | `/api/admin/categories/all-active` | `authAdmin` | Không | Danh sách active category + brands |
| `GET` | `/api/admin/categories/:id` | `authAdmin` | Params: `id` | Chi tiết 1 category + productCount |
| `PUT` | `/api/admin/categories/:id` | `authAdmin` | Params: `id`, Body: `name`, `description`, `image`, `isActive` | Category sau cập nhật |
| `DELETE` | `/api/admin/categories/:id` | `authAdmin` | Params: `id` | Category bị xóa |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!IMPORTANT]
> **Quan hệ Tham chiếu (`ObjectId`)**
> Khác với `Brand` (lưu string `name`), `Category` trong `Product` được lưu dưới dạng `ObjectId` tham chiếu (`category: Schema.Types.ObjectId`). Khi đổi tên danh mục, `Product` không cần cập nhật lại vì ID giữ nguyên.

> [!NOTE]
> **Hiệu năng của `getAll` & `getAllActive`**
> Trong các API trả về danh sách danh mục, controller sử dụng `Promise.all` kết hợp `countDocuments` / `distinct` cho từng item. Với số lượng danh mục nhỏ (< 100), hiệu năng rất tốt. Nếu số lượng danh mục tăng vọt, nên cân nhắc dùng Aggregation `$lookup` hoặc duy trì trường `productCount` đếm sẵn trong collection `category`.

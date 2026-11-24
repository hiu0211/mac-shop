# Context Module: ProductType (Loại sản phẩm & Template thông số)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **ProductType** trong hệ thống `mac-shop`, dựa trên file chính [productType.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/productType.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **ProductType** định nghĩa các loại sản phẩm (ví dụ: `macbook`, `iphone`, `ipad`, `apple-watch`...) và cấu hình khuôn mẫu thông số kỹ thuật động (`attributesTemplate`):
- Định nghĩa schema thuộc tính: Đóng vai trò là "bản thiết kế" thông số cho từng loại sản phẩm. Ví dụ với loại `macbook`, template gồm: `cpu`, `ram`, `storage`, `screen_size`, `resolution`...
- Đảm bảo tính nhất quán dữ liệu: Quy định rõ kiểu nhập liệu (`text`, `number`, `select`), thuộc tính nào là bắt buộc (`required`), và các lựa chọn cho phép (`options`).
- Kiểm tra mã duy nhất: Đảm bảo không trùng mã loại sản phẩm (`code`).
- Bảo vệ dữ liệu sản phẩm: Không cho phép xóa loại sản phẩm nếu đã có sản phẩm thuộc loại đó trong hệ thống.

### Các Actor liên quan
- **Admin**: Tạo loại sản phẩm mới, cập nhật template thông số kỹ thuật, kiểm tra mã `code` khả dụng và xóa loại sản phẩm chưa có liên kết. Tất cả thao tác đều yêu cầu xác thực `authAdmin`.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [productType.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/productType.controller.js) | Xử lý logic chuẩn hóa `code`, validate cấu trúc `attributesTemplate`, CRUD loại sản phẩm và kiểm tra trùng mã. |
| **Routes** | [productType.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/productType.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo API endpoints quản trị và gắn middleware `authAdmin` cho tất cả các route. |
| **Models** | [productType.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/productType.model.js) | Schema Mongoose định nghĩa collection `productType` (`code`, `name`, `attributesTemplate`). |
| | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Schema sản phẩm lưu liên kết qua trường `componentType` (string trùng với `productType.code`). |
| **Middleware** | [checkAuth.js](file:///e:/React%20+%20Node/mac-shop/server/src/auth/checkAuth.js) | Middleware `authAdmin` kiểm tra quyền quản trị viên. |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Tạo loại sản phẩm mới (`create`)
1. **Input**: `code` (ví dụ: "MacBook Air"), `name` ("MacBook Air"), `attributesTemplate` (mảng hoặc chuỗi JSON đại diện mảng các thuộc tính).
2. **Normalize Code**: Chuyển `code` về chữ thường, thay khoảng trắng bằng dấu gạch nối (VD: "macbook-air").
3. **Normalize & Validate `attributesTemplate`**:
   - Parse JSON nếu `attributesTemplate` truyền dưới dạng chuỗi.
   - Ép kiểu `inputType` thuộc nhóm `["text", "number", "select"]`.
   - Chuyển đổi key thuộc tính về dạng snake_case (`cpu_type`, `ram_size`).
   - Nếu `inputType === 'select'`, parse danh sách `options` từ mảng hoặc chuỗi phân tách bởi dấu phẩy.
   - Đảm bảo **không trùng `key`** giữa các thuộc tính trong cùng một template.
4. **Kiểm tra trùng mã Code**: Kiểm tra `code` đã tồn tại trong `modelProductType` chưa. Nếu có ném lỗi.
5. **Lưu DB**: Lưu loại sản phẩm mới và trả về status 201 `Created`.

### 3.2. Cập nhật loại sản phẩm (`update`)
1. **Input**: `req.params.id`, `code`, `name`, `attributesTemplate`.
2. **Validate**: Chuẩn hóa `code` và `attributesTemplate`. Kiểm tra xem `code` mới có trùng với loại sản phẩm khác (`_id != id`) hay không.
3. **Cập nhật DB**: Cập nhật bản ghi và trả về dữ liệu mới nhất.

### 3.3. Xóa loại sản phẩm (`delete`)
1. **Input**: `req.params.id`.
2. **Kiểm tra liên kết sản phẩm (Integrity Check)**:
   - Tra cứu `modelProduct.findOne({ componentType: item.code })`.
   - *Rule nghiệp vụ*: Nếu có sản phẩm đang sử dụng `componentType` bằng mã `code` của loại sản phẩm này, chặn không cho xóa và báo lỗi `BadRequestError("Khong the xoa loai san pham dang duoc su dung")`.

### 3.4. Kiểm tra mã Code tồn tại (`checkCodeExists`)
- Nhận query parameter `code`, chuẩn hóa và tra cứu trong DB.
- Trả về `{ exists: true / false }` phục vụ validation trực tiếp trên UI form tạo sản phẩm ở Frontend.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request
   │
   ▼
[routes/productType.routes.js] ──(authAdmin)──► [controllers/productType.controller.js]
                                                           │
                                ┌──────────────────────────┴──────────────────────────┐
                                ▼                                                     ▼
                   [models/productType.model]                              [models/products.model]
                   (ProductType DB Operations)                            (Check componentType usage)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/product-types` | `authAdmin` | Body: `code`, `name`, `attributesTemplate` | ProductType mới (Status 201) |
| `GET` | `/api/product-types` | `authAdmin` | Không | Danh sách tất cả loại sản phẩm |
| `PUT` | `/api/product-types/:id` | `authAdmin` | Params: `id`, Body: `code`, `name`, `attributesTemplate` | ProductType sau cập nhật |
| `DELETE` | `/api/product-types/:id` | `authAdmin` | Params: `id` | ProductType đã bị xóa |
| `GET` | `/api/product-types/check-code` | `authAdmin` | Query: `code` | `{ exists: boolean }` |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!WARNING]
> **Thay đổi `code` khi đã có sản phẩm sử dụng**
> Trong logic `update`, nếu Admin sửa `code` của loại sản phẩm (ví dụ từ `macbook` sang `mac-book`), trường `componentType` ở các sản phẩm trong bảng `Product` sẽ bị lệch (do Product lưu String `componentType`). Nên cân nhắc đồng bộ `Product.componentType` khi `code` thay đổi hoặc khóa không cho sửa `code` nếu đã có sản phẩm sử dụng.

> [!NOTE]
> **Xử lý `attributesTemplate` đa linh hoạt**
> Helper `normalizeAttributesTemplate` hỗ trợ xử lý cả chuỗi JSON lẫn Array object, đồng thời chấp nhận các biến thể field name cũ (`name` thay cho `key`/`label`, `type` thay cho `inputType`). Logic này giúp hệ thống hoạt động ổn định khi làm việc với nhiều phiên bản Frontend khác nhau.

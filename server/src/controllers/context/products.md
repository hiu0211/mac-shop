# Context Module: Products (Sản phẩm)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Product** trong hệ thống `mac-shop`, dựa trên file chính [products.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/products.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Products** chịu trách nhiệm quản lý toàn bộ vòng đời và thông tin của sản phẩm trong cửa hàng thương mại điện tử `mac-shop`. Bao gồm:
- Quản lý danh mục sản phẩm (CRUD): Thêm mới, cập nhật, xóa, danh sách phân trang, chi tiết sản phẩm.
- Quản lý cấu hình thuộc tính động: Gắn liền sản phẩm với loại sản phẩm ([productType](file:///e:/React%20+%20Node/mac-shop/server/src/models/productType.model.js)) để tự động chuẩn hóa và validate danh sách thông số kỹ thuật (`specifications`).
- Quản lý biến thể màu sắc ([colorOptions](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js#L28-L40)): Quản lý hình ảnh, mức giá và trạng thái mặc định cho từng phiên bản màu.
- Quản lý tính giá & giảm giá: Hỗ trợ giảm giá theo phần trăm (`discount`), tự động tính toán giá bán thực tế (`finalPrice`) và duy trì tương thích ngược với dữ liệu cũ (`priceDiscount`).
- Tích hợp Flash Sale: Tự động tra cứu và nhúng thông tin chương trình [Flash Sale](file:///e:/React%20+%20Node/mac-shop/server/src/services/flashSaleService.js) đang hoạt động khi hiển thị danh sách hoặc chi tiết sản phẩm.
- Lọc & Tìm kiếm nâng cao: Tìm kiếm theo từ khóa/thương hiệu, lọc đa tiêu chí (danh mục, thương hiệu, khoảng giá) kết hợp sắp xếp.
- Upload hình ảnh: Xử lý nhận tệp tin tải lên từ client và lưu trữ thông qua Cloudinary.

### Các Actor liên quan
- **Guest / Customer (Người dùng/Khách hàng)**: Xem danh sách sản phẩm, xem chi tiết, tìm kiếm từ khóa, lọc sản phẩm theo mức giá/danh mục/thương hiệu.
- **Admin (Quản trị viên)**: Tạo sản phẩm mới, cập nhật thông tin/thông số kỹ thuật/biến thể màu, xóa sản phẩm, upload hình ảnh sản phẩm lên Cloudinary.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [products.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/products.controller.js) | Xử lý logic nghiệp vụ chính, validate dữ liệu đầu vào, định dạng dữ liệu trả về cho tất cả request liên quan đến sản phẩm. |
| **Routes** | [products.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/products.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Khai báo các API endpoint, gắn middleware (Multer storage, Auth Admin) và điều hướng đến controller. |
| **Models / Schema** | [products.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/products.model.js) | Mongoose Schema định nghĩa cấu trúc dữ liệu sản phẩm, thông số kỹ thuật, biến thể màu sắc và đánh giá (reviews). |
| | [productType.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/productType.model.js) | Schema loại sản phẩm chứa `attributesTemplate` (khuôn mẫu thông số kỹ thuật động). |
| | [category.model.js](file:///e:/React%20+%20Node/mac-shop/server/src/models/category.model.js) | Schema danh mục sản phẩm (máy tính, phụ kiện, v.v.). |
| **Services / Utils** | [flashSaleService.js](file:///e:/React%20+%20Node/mac-shop/server/src/services/flashSaleService.js) | Service kiểm tra Flash Sale đang kích hoạt của sản phẩm (`getActiveFlashSaleForProduct`). |
| | [cloudinary.js](file:///e:/React%20+%20Node/mac-shop/server/src/utils/cloudinary.js) | Utility đẩy buffer ảnh lên Cloudinary CDN (`uploadMultipleToCloudinary`). |
| | [checkAuth.js](file:///e:/React%20+%20Node/mac-shop/server/src/auth/checkAuth.js) | Middleware xác thực quyền Admin (`authAdmin`). |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Thêm mới / Cập nhật sản phẩm (Admin)
```text
Admin input -> Validate cơ bản -> Check ProductType & Category -> Validate Specs theo Template -> Normalize Color Options -> Tính toán Discount -> Save DB
```

#### Step-by-step:
1. **Kiểm tra thông tin bắt buộc**:
   - `name`, `brand`, `images` (ít nhất 1 ảnh), `price` (≥ 0), `stock` (≥ 0), `componentType`, `category` (hoặc `categoryId`).
   - *Rule nghiệp vụ*: Tránh tạo sản phẩm "mồ côi" không thuộc danh mục hoặc loại sản phẩm nào.

2. **Xác thực Loại sản phẩm (`productType`) & Danh mục (`category`)**:
   - Truy vấn `productType` theo mã `code` (ví dụ: `macbook`, `iphone`). Nếu không tìm thấy, báo lỗi.
   - Truy vấn `category` theo `_id`. Nếu không tồn tại, báo lỗi.

3. **Validate & Chuẩn hóa Thông số kỹ thuật (`specifications`)**:
   - So sánh danh sách specs nhận từ client với `attributesTemplate` trong `productType`.
   - Nếu thuộc tính có `inputType === 'number'`, ép kiểu và kiểm tra số hợp lệ.
   - Nếu thuộc tính có `inputType === 'select'`, bắt buộc giá trị nhập phải thuộc danh sách `options` cho phép.
   - Kiểm tra các thuộc tính đánh dấu `required: true` trong template. Nếu thiếu, chặn lại và trả lỗi ngay lập tức.
   - *Rule nghiệp vụ*: Đảm bảo dữ liệu thông số kỹ thuật đồng nhất theo đúng chuẩn của từng loại sản phẩm, không cho phép nhập tùy tiện.

4. **Chuẩn hóa Biến thể màu sắc (`colorOptions`)**:
   - Đảm bảo tên các màu không bị trùng lặp (không phân biệt hoa/thường).
   - Tự động sinh `key` duy nhất dạng slug (ví dụ: `space-gray`, `space-gray-2` nếu trùng key).
   - Đảm bảo có **đúng 1 màu mặc định (`isDefault = true`)**. Nếu client truyền nhiều màu mặc định, màu đầu tiên đánh dấu sẽ được giữ. Nếu không chọn màu mặc định, hệ thống tự động gán phần tử đầu tiên làm mặc định.

5. **Giải quyết logic Giá & Giảm giá (`discount` / `priceDiscount`)**:
   - Tỷ lệ giảm giá `discount` được giới hạn trong khoảng `[0, 100]%`.
   - Giá thực tế sau giảm: `finalPrice = Math.round(price * (100 - discount) / 100)`.
   - *Tương thích ngược*: Nếu request không gửi `discount` nhưng có `priceDiscount` (giá cũ), hệ thống tự suy ra `% discount = Math.round((price - priceDiscount) / price * 100)`.

---

### 3.2. Hiển thị danh sách & Chi tiết sản phẩm (Guest / Customer)

#### Xem danh sách (`getProducts` / `getAllProduct`):
1. Client gửi request lấy danh sách (có thể truyền `page`, `limit`, hoặc bộ lọc `brand`, `componentType`, `category`).
2. Server truy vấn DB MongoDB và định dạng lại dữ liệu trả về cho từng sản phẩm:
   - Thêm thông tin danh mục (`categoryId`, `categoryName`).
   - Thêm `defaultColorKey` để Frontend biết màu nào hiển thị mặc định.
   - Kiểm tra và đính kèm thông tin **Flash Sale** (giá flash sale, số lượng còn lại, thời gian diễn ra) nếu sản phẩm đó đang nằm trong chiến dịch Flash Sale khả dụng.

#### Xem chi tiết sản phẩm (`getProductById`):
1. Client gửi request kèm query parameter `id`.
2. Server tìm sản phẩm theo ID, tra cứu `productType` tương ứng và `category`.
3. Kiểm tra Flash Sale active thông qua `getActiveFlashSaleForProduct(id)`.
4. Trả về thông tin đầy đủ gồm chi tiết thông số, danh sách màu sắc, đánh giá và Flash Sale (nếu có).

---

### 3.3. Lọc sản phẩm nâng cao (`filterProduct`)

1. Client gửi các tham số lọc: `brand`, `category`, `minPrice`, `maxPrice`, `priceRange` (`under20`, `20to40`, `above40`), `pricedes` (`asc` / `desc`), `page`, `limit`.
2. **Lọc trên Database**: Server lọc theo `brand` và `category` trước.
3. **Lọc In-Memory**: 
   - Lấy giá thực tế của sản phẩm (`item.priceDiscount > 0 ? item.priceDiscount : item.price` hoặc `finalPrice`).
   - Lọc theo khoảng giá `minPrice` - `maxPrice` hoặc mã `priceRange`.
4. **Sắp xếp & Phân trang In-Memory**:
   - Sắp xếp tăng dần / giảm dần theo giá thực tế.
   - Thực hiện `slice((page - 1) * limit, page * limit)` để phân trang và trả kết quả.

---

### 3.4. Upload hình ảnh sản phẩm (`uploadImage`)

1. Route sử dụng middleware `multer({ storage: multer.memoryStorage() })` nhận danh sách file ảnh đính kèm trong form-data (`images`).
2. Controller đọc mảng buffer từ `req.files`.
3. Xác định thư mục lưu trữ trên Cloudinary (mặc định là `mac-shop/products` hoặc folder truyền qua `req.body.folder`).
4. Gọi `uploadMultipleToCloudinary(buffers, folder)` đẩy ảnh lên Cloudinary và nhận về mảng URL ảnh công khai.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
HTTP Request 
   │
   ▼
[routes/index.js] ──(Routing)──► [routes/products.routes.js]
                                        │
                                        ├─► Multer (Memory Storage for Images)
                                        ├─► authAdmin Middleware (Token Check)
                                        │
                                        ▼
                           [controllers/products.controller.js]
                                        │
             ┌──────────────────────────┼──────────────────────────┐
             ▼                          ▼                          ▼
    [models/products.model]   [models/productType.model]   [services/flashSaleService]
             │                          │                          │
             └──────────────────────────┼──────────────────────────┘
                                        ▼
                                 MongoDB Database
                                        │
                                        ▼
                        [core/success.response (OK)] ──► Client Response
```

---

### Danh sách API Endpoints liên quan

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/add-product` | `authAdmin`, `upload.array("images")` | Body: product fields, colorOptions, specifications | Standardized Product Object |
| `POST` | `/api/upload-image` | `upload.array("images")` | Form-data: `images[]`, `folder` (optional) | Mảng các URL hình ảnh Cloudinary |
| `GET` | `/api/products` | *(Public)* | Query: `page`, `limit` | Mảng sản phẩm phân trang + Metadata |
| `GET` | `/api/product` | *(Public)* | Query: `id` | Chi tiết 1 sản phẩm + FlashSale + Category |
| `GET` | `/api/all-product` | *(Public)* | Query: `brand`, `componentType`, `category` | Danh sách sản phẩm thỏa bộ lọc |
| `POST` | `/api/edit-product` | *(Public)* | Body: `_id`, updated fields | Sản phẩm đã cập nhật |
| `DELETE` | `/api/delete-product` | *(Public)* | Query: `id` | Sản phẩm đã bị xóa |
| `GET` | `/api/search-product` | *(Public)* | Query: `keyword`, `brand`, `page`, `limit` | Mảng sản phẩm phù hợp từ khóa + Phân trang |
| `GET` | `/api/filter-product` | *(Public)* | Query: `brand`, `category`, `priceRange`, `minPrice`, `maxPrice`, `pricedes`, `page`, `limit` | Mảng sản phẩm sau lọc giá/sắp xếp |

---

### Tương tác Database & Quan hệ Schema

```mermaid
erDiagram
    PRODUCT {
        ObjectId _id PK
        String name
        String brand
        ObjectId category FK
        Number price
        Number discount
        Number costPrice
        Number priceDiscount
        StringArray images
        Number stock
        String componentType
        Array specifications
        Array colorOptions
        Array reviews
    }

    PRODUCT_TYPE {
        ObjectId _id PK
        String code UK
        String name
        Array attributesTemplate
    }

    CATEGORY {
        ObjectId _id PK
        String name
        String slug UK
    }

    FLASH_SALE {
        ObjectId _id PK
        ObjectId product FK
        Number flashSalePrice
        Number quantity
        Number soldQuantity
        Boolean isActive
    }

    USER {
        ObjectId _id PK
        String email
    }

    PRODUCT ||--o{ CATEGORY : "belongs to (category)"
    PRODUCT ||--o{ PRODUCT_TYPE : "referenced by (componentType = code)"
    PRODUCT ||--o{ FLASH_SALE : "has active (product = _id)"
    PRODUCT ||--o{ USER : "reviewed by (reviews.userId)"
```

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!WARNING]
> **Thiếu Middleware `authAdmin` ở một số Route sửa/xóa sản phẩm**
> Trong `products.routes.js`, hiện chỉ có `/api/add-product` được bảo vệ bởi middleware `authAdmin`. Các endpoint nguy hiểm khác như `/api/edit-product`, `/api/delete-product` và `/api/upload-image` đang là route công khai. Khi refactor hoặc bổ sung tính năng bảo mật, cần gắn bổ sung `authAdmin` cho các route này.

> [!IMPORTANT]
> **Hiệu năng của `filterProduct` (Lọc In-Memory)**
> Hàm `filterProduct` hiện tải toàn bộ danh sách sản phẩm thỏa mãn `brand`/`category` từ MongoDB về bộ nhớ Node.js server rồi mới dùng JavaScript `.filter()` khoảng giá và `.sort()`. Khi dung lượng bảng sản phẩm tăng lớn, việc này sẽ gây tốn RAM và nghẽn CPU. Hướng tối ưu về sau là chuyển toàn bộ điều kiện giá và sắp xếp vào Mongoose/MongoDB Aggregation Pipeline.

> [!NOTE]
> **Tương thích ngược dữ liệu giá (`priceDiscount` vs `discount`)**
> Logic xử lý giá có hàm trợ giúp `resolveDiscountInfo` để vừa hỗ trợ `discount` (% giảm giá) vừa hỗ trợ `priceDiscount` (giá sau giảm của phiên bản cũ). Đảm bảo giữ nguyên helper này nếu chưa migration xong dữ liệu DB cũ.

> [!NOTE]
> **Logic mặc định của Biến thể màu sắc (`colorOptions`)**
> Mọi thao tác lưu/sửa màu sắc đều đi qua `normalizeColorOptions`. Nếu client truyền mảng màu mà không đánh dấu màu nào là `isDefault: true`, hệ thống sẽ tự động ép màu đầu tiên làm mặc định. Cần lưu ý logic này khi viết test case hoặc làm giao diện chọn màu sắc ở Frontend.

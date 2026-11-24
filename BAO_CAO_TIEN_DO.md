# Báo cáo tiến độ và phân tích chức năng Mac-Shop

**Ngày khảo sát:** 07/11/2026  
**Phạm vi:** mã nguồn hiện có trong `client/`, `server/`, cấu hình, tài liệu và lịch sử Git.  
**Cách đánh giá:** chỉ kết luận những gì có thể kiểm chứng từ code. “Hoàn thiện” nghĩa là đã có UI, API và luồng chính; không có nghĩa là đã kiểm thử production. Phần trăm là ước tính theo mức độ hoàn thành UI + API + xử lý nghiệp vụ + tích hợp.

## 1. Tổng quan dự án

### Mục đích và người dùng

Mac-Shop là website thương mại điện tử bán sản phẩm Mac/Apple. Người mua có thể xem, tìm kiếm, lọc, so sánh sản phẩm, thêm vào giỏ, dùng mã giảm giá, đặt hàng và theo dõi lịch sử đơn. Admin quản trị có thể quản lý sản phẩm, danh mục, thương hiệu, đơn hàng, người dùng, khuyến mãi, hạng VIP, tin nhắn và đánh giá.

Bằng chứng: `client/src/Routes/index.jsx`, `client/src/Components/MainHome/`, `server/src/routes/`, `server/src/models/`.

### Tech stack và kiến trúc

| Thành phần | Công nghệ/kiến trúc | Bằng chứng |
|---|---|---|
| Frontend | React 18, Vite, JavaScript JSX, SCSS | `client/package.json`, `client/vite.config.js` |
| Backend | Node.js, Express 4, CommonJS | `server/package.json`, `server/src/server.js` |
| Database | MongoDB qua Mongoose 8 | `server/src/config/ConnectDB.js`, `server/src/models/` |
| State | React Context API; không dùng Redux | `client/src/store/Provider.jsx`, `client/src/store/Context.jsx` |
| Routing | React Router DOM; route public/private và layout admin | `client/src/main.jsx`, `client/src/Routes/index.jsx` |
| Gọi API | Axios wrapper, cookie credentials, interceptor refresh token | `client/src/Config/request.jsx` |
| Xác thực | Cookie JWT; token người dùng ký RS256 bằng cặp khóa RSA lưu theo user | `server/src/auth/checkAuth.js`, `server/src/services/tokenSevices.js` |
| Thanh toán | COD, MoMo, VNPay | `server/src/controllers/payments.controller.js`, `server/src/models/payments.model.js` |
| Dịch vụ ngoài | Google OAuth, Gmail/Nodemailer, Cloudinary, Gemini AI | `server/src/services/`, `server/src/utils/`, `server/.env` |
| Giao diện | Ant Design, Font Awesome, Lucide, Swiper, Chart.js | `client/package.json` |

Đây là cấu trúc frontend/backend tách thư mục, không phải monorepo có package root chung. README frontend hiện vẫn là README mẫu Vite; README backend chỉ có hướng dẫn rất ngắn (`client/README.md`, `server/README.md`). Không thấy `.env.example`, CI/CD hoặc cấu hình deploy trong các file đã khảo sát.

## 2. Mô tả chức năng website

### 2.1. Xác thực và tài khoản

#### Đăng ký, đăng nhập và đăng xuất (route: `/register`, `/login`)

- **Mô tả:** người dùng đăng ký bằng họ tên, email, số điện thoại, mật khẩu; đăng nhập bằng email/mật khẩu hoặc Google; đăng xuất qua header.
- **Luồng chính:** nhập form → frontend kiểm tra cơ bản → gọi `/api/register` hoặc `/api/login` → backend hash/kiểm tra mật khẩu, tạo cookie token → Context gọi `/api/auth` để tải user.
- **Dữ liệu & API:** `/api/register`, `/api/login`, `/api/login-google`, `/api/auth`, `/api/logout`, `/api/refresh-token`; cookie `token`, `refreshToken`, `logged`; user model.
- **Trạng thái:** ✅ **Hoàn thiện** cho luồng chính; Google phụ thuộc credential/env bên ngoài.
- **File chính:** `client/src/Pages/RegisterUser/RegisterUser.jsx`, `client/src/Pages/LoginUser/LoginUser.jsx`, `client/src/Components/Header/Header.jsx`, `client/src/store/Provider.jsx`, `server/src/routes/users.routes.js`, `server/src/controllers/users.controller.js`, `server/src/services/tokenSevices.js`.

#### Quên/đặt lại mật khẩu (route: `/forgot-password`)

- **Mô tả:** nhập email để yêu cầu mật khẩu/OTP qua email; backend có bước xác nhận OTP và cập nhật mật khẩu.
- **Luồng chính đang có:** form email → `/api/forgot-password`; backend tạo OTP hash, gửi mail. Backend còn `/api/reset-password`, nhưng frontend không có route/page nhập OTP và mật khẩu mới.
- **Dữ liệu & API:** `users.controller.js`, `otp.model.js`, `MailForgotPassword.js`, `mailService.js`.
- **Trạng thái:** 🟡 **Làm dở** — UI chỉ hoàn tất bước gửi yêu cầu; bước reset tương ứng chưa được nối vào route frontend.
- **File chính:** `client/src/Pages/ForgotPassword/ForgotPassword.jsx`, `client/src/Routes/index.jsx`, `server/src/controllers/users.controller.js`, `server/src/routes/users.routes.js`, `server/src/models/otp.model.js`.

#### Trang thông tin cá nhân và wishlist (route: `/info-user/:id`)

- **Mô tả:** xem/cập nhật thông tin, đổi mật khẩu, xem đơn hàng, nhắn tin về đơn, đánh giá sản phẩm, xem wishlist và hạng VIP.
- **Luồng chính:** xác thực user → tải hồ sơ/đơn/wishlist/VIP → cập nhật thông tin hoặc thao tác trên đơn.
- **Dữ liệu & API:** `/api/auth`, `/api/update-info-user`, `/api/update-password`, `/api/get-history-order`, `/api/wishlist`, các API contact/review/order; `users`, `payments`, `products`, `vipTier`.
- **Trạng thái:** ✅ **Hoàn thiện** ở mức UI/API chính; cần kiểm thử end-to-end các trạng thái đơn và quyền sở hữu dữ liệu.
- **File chính:** `client/src/Pages/InfoUser/index.jsx`, `client/src/Pages/InfoUser/Components/InfoUser/InfoUser.jsx`, `client/src/Pages/InfoUser/Components/InfoUser/ModalUpdatePassword/ModalUpdatePassword.jsx`, `server/src/controllers/users.controller.js`, `server/src/controllers/payments.controller.js`, `server/src/controllers/wishlist.controller.js`.

### 2.2. Khám phá và mua sản phẩm

#### Trang chủ, menu, tìm kiếm và sản phẩm nổi bật (route: `/`)

- **Mô tả:** hiển thị header/footer, banner, sản phẩm nổi bật, tìm kiếm theo từ khóa/hãng, chatbot tư vấn.
- **Luồng chính:** trang chủ gọi `/api/products`; header tải hãng/danh mục và tìm kiếm; kết quả có phân trang; chatbot gửi câu hỏi tới `/chat`.
- **Dữ liệu & API:** `products`, `brands`, `categories`; `requestGetProducts`, `requestSearchProduct`, `requestAskQuestion`; Gemini backend.
- **Trạng thái:** ✅ **Hoàn thiện** luồng chính. Banner hiện dùng URL ảnh hard-code từ website bên ngoài.
- **File chính:** `client/src/App.jsx`, `client/src/Components/MainHome/`, `client/src/Components/Header/Header.jsx`, `client/src/utils/Chatbot.jsx`, `server/src/controllers/products.controller.js`, `server/src/utils/Chatbot.js`, `server/src/server.js`.

#### Danh mục, lọc và sắp xếp (route: `/category`)

- **Mô tả:** xem toàn bộ sản phẩm, lọc theo khoảng giá/hãng, sắp xếp tăng giảm giá, phân trang.
- **Luồng chính:** tải hãng → gửi bộ lọc tới `/api/filter-product` → hiển thị card → chọn hai sản phẩm để so sánh.
- **Dữ liệu & API:** `/api/filter-product`, `/api/brands`; dữ liệu từ MongoDB `products`, `brands`, `categories`.
- **Trạng thái:** ✅ **Hoàn thiện** về UI/API chính; lỗi tải dữ liệu hiện chủ yếu ghi console, chưa có trạng thái lỗi rõ trên màn hình.
- **File chính:** `client/src/Pages/Category/Category.jsx`, `client/src/Components/CardBody/CardBody.jsx`, `server/src/routes/products.routes.js`, `server/src/controllers/products.controller.js`.

#### Chi tiết sản phẩm (route: `/product/:id`) 

- **Mô tả:** xem ảnh, giá, tồn kho, màu/biến thể, thông số, đánh giá; thêm giỏ và wishlist.
- **Luồng chính:** gọi `/api/product?id=...` → chọn biến thể/số lượng → thêm `/api/add-to-cart`; user đăng nhập có thể wishlist và xem review.
- **Dữ liệu & API:** product model, product type, category, flash sale, cart, wishlist.
- **Trạng thái:** 🟡 **Làm dở** — chức năng chính có, nhưng một số trạng thái loading/lỗi và dữ liệu rỗng chưa được trình bày nhất quán.
- **File chính:** `client/src/Pages/DetailProduct/DetailProduct.jsx`, `client/src/Components/CardBody/CardBody.jsx`, `server/src/controllers/products.controller.js`, `server/src/controllers/cart.controller.js`, `server/src/models/products.model.js`.

#### So sánh sản phẩm (route: `/compare-product/:id1/:id2`)

- **Mô tả:** đặt hai sản phẩm cạnh nhau và hiển thị bảng so sánh thông số bằng AI.
- **Luồng chính:** tải hai sản phẩm → gọi `/compare-product` → hiển thị kết quả so sánh.
- **Dữ liệu & API:** `/api/product`, `/compare-product`, `AICompareProduct.js`.
- **Trạng thái:** 🟡 **Làm dở** — có API và UI, nhưng phần thông tin chính sách trong component chứa nội dung hard-code; lần tải sản phẩm đầu không có catch lỗi rõ ràng.
- **File chính:** `client/src/Pages/CompareProduct/CompareProduct.jsx`, `server/src/utils/AICompareProduct.js`, `server/src/server.js`.

### 2.3. Giỏ hàng, khuyến mãi và đặt hàng

#### Giỏ hàng (route: `/cart`)

- **Mô tả:** xem sản phẩm, chọn màu, đổi số lượng, xóa, nhập thông tin giao hàng, chọn coupon và chuyển thanh toán.
- **Luồng chính:** tải `/api/get-cart` → cập nhật `/api/update-quantity-cart` hoặc xóa → validate/apply/remove coupon → chuyển `/payment/:id`.
- **Dữ liệu & API:** cart model có giá gốc, giá cuối, giảm giá, coupon và thông tin giao hàng; các API cart/coupon.
- **Trạng thái:** ✅ **Hoàn thiện** luồng chính; cần kiểm thử concurrency tồn kho/flash sale thực tế.
- **File chính:** `client/src/Pages/Cart/Cart.jsx`, `server/src/controllers/cart.controller.js`, `server/src/services/couponService.js`, `server/src/routes/cart.routes.js`, `server/src/routes/coupons.routes.js`.

#### Thanh toán và lịch sử đơn (route: `/payment/:id`, `/info-user/:id`)

- **Mô tả:** đặt COD, MoMo hoặc VNPay; kiểm tra kết quả thanh toán; xem, hủy, mua lại đơn.
- **Luồng chính:** gửi `/api/payment` → tạo đơn/đường dẫn thanh toán → kiểm tra `/api/check-payment-momo` hoặc `/api/check-payment-vnpay` → hiển thị kết quả; user xem `/api/get-history-order`.
- **Dữ liệu & API:** `payments`, `cart`, `products`, `couponUsage`; controller thanh toán có cập nhật tồn kho, trạng thái và review.
- **Trạng thái:** 🟡 **Làm dở** — nhiều nghiệp vụ đã triển khai nhưng không có test tích hợp với cổng thanh toán, nên chưa thể xác nhận production.
- **File chính:** `client/src/Pages/Payments/Payments.jsx`, `client/src/Pages/InfoUser/Components/InfoUser/InfoUser.jsx`, `server/src/controllers/payments.controller.js`, `server/src/routes/payments.routes.js`, `server/src/models/payments.model.js`.

### 2.4. Quản trị hệ thống

Tất cả route `/admin/*` dưới đây được bọc bởi `ProtectedAdminRoute` và backend có `authAdmin`, trừ các lỗ hổng route sản phẩm được nêu ở phần rủi ro.

#### Đăng nhập và dashboard (route: `/admin/login`, `/admin`)

- **Mô tả:** admin đăng nhập, xem KPI, doanh thu theo thời gian, trạng thái đơn, sản phẩm và khách hàng nổi bật.
- **Dữ liệu & API:** `/api/admin/login`, `/api/admin/auth`, `/api/get-admin-stats`, `/statistics`; Chart.js.
- **Trạng thái:** ✅ **Hoàn thiện** ở mức màn hình và API.
- **File chính:** `client/src/Pages/Admin/AdminLogin.jsx`, `client/src/Pages/Admin/MainLayout.jsx`, `client/src/Pages/Admin/Dashboard/Dashboard.jsx`, `server/src/controllers/users.controller.js`, `server/src/controllers/revenue.controller.js`.

#### Quản lý sản phẩm (route: `/admin/products`, `/admin/products/add`, `/admin/products/:productId/edit`)

- **Mô tả:** xem/lọc sản phẩm, thêm/sửa/xóa, upload ảnh, chọn thương hiệu/danh mục/loại sản phẩm, cấu hình màu và thuộc tính động.
- **Dữ liệu & API:** `/api/all-product`, `/api/add-product`, `/api/edit-product`, `/api/delete-product`, `/api/upload-image`; Cloudinary; product/productType/category/brand.
- **Trạng thái:** 🟡 **Làm dở** — UI khá đầy đủ nhưng quyền bảo vệ API sửa/xóa/upload chưa nhất quán.
- **File chính:** `client/src/Pages/Admin/ProductManagement/ProductManagement.jsx`, `client/src/Pages/Admin/ProductManagement/UpsertProduct.jsx`, `server/src/routes/products.routes.js`, `server/src/controllers/products.controller.js`, `server/src/utils/cloudinary.js`.

#### Quản lý loại sản phẩm, danh mục và thương hiệu

- **Route:** `/admin/product-types`, `/admin/product-types/add`, `/admin/product-types/:productTypeId/edit`, `/admin/categories`, `/admin/brands`.
- **Mô tả:** CRUD loại sản phẩm/thuộc tính động, danh mục và hãng; upload ảnh/logo và bật/tắt trạng thái.
- **Dữ liệu & API:** routes `productType.routes.js`, `categories.routes.js`, `brands.routes.js`; các model tương ứng.
- **Trạng thái:** ✅ **Hoàn thiện** về CRUD và phân quyền backend.
- **File chính:** `client/src/Pages/Admin/ManagerProductType/`, `client/src/Pages/Admin/CategoryManagement/CategoryManagement.jsx`, `client/src/Pages/Admin/BrandManagement/BrandManagement.jsx`, `server/src/controllers/productType.controller.js`, `server/src/controllers/categories.controller.js`, `server/src/controllers/brands.controller.js`.

#### Quản lý đơn hàng, người dùng, tin nhắn và đánh giá

- **Route:** `/admin/orders`, `/admin/users`, `/admin/messages`, `/admin/reviews`.
- **Mô tả:** đổi trạng thái/xóa đơn, xem chi tiết; tạo tài khoản và sửa quyền/trạng thái; trả lời tin nhắn theo đơn; trả lời/xóa đánh giá.
- **Dữ liệu & API:** payments/users/products; `/api/get-order-admin`, `/api/update-status-order`, `/api/get-all-users`, `/api/update-user-role`, `/api/update-user-status`, nhóm `/api/order-contact` và `/api/admin/reviews`.
- **Trạng thái:** ✅ **Hoàn thiện** ở mức UI/API chính.
- **File chính:** `client/src/Pages/Admin/OrderManagement/`, `client/src/Pages/Admin/UserManagement/UserManagement.jsx`, `client/src/Pages/Admin/MessageManagement/MessageManagement.jsx`, `client/src/Pages/Admin/ReviewManagement/ReviewManagement.jsx`, `server/src/controllers/payments.controller.js`, `server/src/controllers/users.controller.js`.

#### Coupon, Flash Sale và VIP tier

- **Route:** `/admin/coupons`, `/admin/flash-sales`, `/admin/vip-tiers`.
- **Mô tả:** tạo/sửa/xóa/kích hoạt coupon; tạo chương trình giảm giá theo sản phẩm và thời gian; cấu hình hạng VIP theo chi tiêu.
- **Dữ liệu & API:** `coupon`, `couponUsage`, `flashSale`, `vipTier`; `couponService.js`, `flashSaleService.js`, `vipTierService.js`.
- **Trạng thái:** ✅ **Hoàn thiện** về chức năng quản trị và service nghiệp vụ; cần test tải cao và giao dịch đồng thời.
- **File chính:** `client/src/Pages/Admin/CouponManagement/CouponManagement.jsx`, `client/src/Pages/Admin/FlashSaleManagement/FlashSaleManagement.jsx`, `client/src/Pages/Admin/VipTierManagement/VipTierManagement.jsx`, `server/src/controllers/coupons.controller.js`, `server/src/controllers/flashSale.controller.js`, `server/src/services/vipTierService.js`.

### 2.5. Chức năng chưa làm hoặc chưa đủ dữ liệu kết luận

- **Chưa làm rõ/Chưa xác định được:** triển khai production, CI/CD, domain, monitoring và quy trình backup MongoDB; không có cấu hình deploy/CI trong repo.
- **Chưa làm ở frontend:** màn hình nhập OTP/mật khẩu mới cho endpoint `/api/reset-password`; hiện chỉ có route `/forgot-password`.
- **Chưa có test tự động:** không tìm thấy file test/spec; `server/package.json` dùng script mặc định `echo "Error: no test specified" && exit 1`.
- **Chưa có i18n:** giao diện dùng chuỗi tiếng Việt trực tiếp trong JSX; không có thư viện hoặc resource dịch.

## 3. Báo cáo tiến độ

### Bảng tổng hợp

| Module | Trạng thái | % ước tính | Ghi chú |
|---|---:|---:|---|
| Nền tảng frontend/backend | ✅ Hoàn thiện | 85% | Chạy được, build frontend thành công; thiếu test/deploy chuẩn |
| Xác thực tài khoản | ✅ Hoàn thiện | 85% | Login/register/Google/refresh hoạt động theo code |
| Quên mật khẩu | 🟡 Làm dở | 65% | Backend reset OTP có nhưng thiếu UI nối bước reset |
| Catalog, tìm kiếm, lọc | ✅ Hoàn thiện | 85% | API thật, phân trang và filter đã có |
| Chi tiết/so sánh sản phẩm | 🟡 Làm dở | 75% | Có API/UI; còn hard-code và xử lý lỗi chưa đồng nhất |
| Giỏ hàng/coupon | ✅ Hoàn thiện | 85% | Có tính giá, coupon usage và cập nhật giỏ |
| Thanh toán/đơn hàng | 🟡 Làm dở | 75% | Có COD/MoMo/VNPay nhưng chưa có test cổng thanh toán |
| Hồ sơ/wishlist/review | ✅ Hoàn thiện | 80% | Có nhiều luồng user và API tương ứng |
| Admin CRUD/catalog | ✅ Hoàn thiện | 85% | Nhiều màn hình quản trị và validation |
| Admin đơn hàng/user/message/review | ✅ Hoàn thiện | 80% | Có API và màn hình thao tác |
| Khuyến mãi/VIP/dashboard | ✅ Hoàn thiện | 80% | Có service và dữ liệu thật; thiếu kiểm thử tải |
| Kiểm thử, vận hành, tài liệu | ❌ Chưa làm | 25% | Không có test; README còn sơ lược; không thấy CI/deploy |

**Tỷ lệ tổng thể ước tính: khoảng 78%.** Cách tính: trung bình có trọng số của 10 nhóm nghiệp vụ chính, trong đó checkout/auth/catalog/admin được tính trọng số cao hơn UI phụ trợ; trừ điểm cho các phần có UI/API nhưng thiếu một bước luồng, chưa có test hoặc có rủi ro bảo mật. Đây là ước tính từ code, không phải tỷ lệ nghiệm thu business.

### Những gì đã làm tốt

- Có phân tách frontend/backend, controller–service–model tương đối rõ.
- Có nhiều luồng thương mại điện tử hoàn chỉnh: sản phẩm, giỏ, coupon, đơn, thanh toán, review.
- Có phân quyền admin ở layout và phần lớn route backend.
- Có refresh token, cookie credentials, kiểm tra tài khoản bị khóa và rate limiter cho forgot password.
- Có xử lý loading/error/empty ở nhiều màn hình Ant Design; SCSS có các breakpoint cho nhiều trang.
- Có tài liệu luồng `flow.md`, sơ đồ class và context module.

### Những gì đang làm dở, có bằng chứng

- Reset password thiếu UI bước OTP/mật khẩu mới: `client/src/Routes/index.jsx`, `server/src/routes/users.routes.js`, `server/src/controllers/users.controller.js`.
- Admin product API không bảo vệ đồng đều: `server/src/routes/products.routes.js`.
- Có hard-code chính sách/điều kiện so sánh: `client/src/Pages/CompareProduct/CompareProduct.jsx`.
- Có 5 cảnh báo exhaustive-deps khi chạy `npm run lint`, tại `CategoryManagement.jsx`, `ProductManagement.jsx`, `Cart.jsx`, `useDebounce.jsx`, `useDebounceCallback.jsx`.
- Banner dùng URL bên ngoài: `client/src/Components/MainHome/SlideHome/SlideHome.jsx`.
- Có log lỗi/thông tin ở client/server, ví dụ `RegisterUser.jsx`, `OrderManagement.jsx`, `payments.controller.js`, `auditLogger.middleware.js`.

### Những gì chưa có nhưng nên có

- Bộ test unit/integration/e2e cho auth, tồn kho, coupon, thanh toán và phân quyền.
- UI hoàn chỉnh cho reset password; trang 404 và trạng thái lỗi chung.
- `.env.example`, tài liệu cài đặt đầy đủ, migration/seed rõ ràng và hướng dẫn triển khai.
- Audit/security logging có cấu trúc, monitoring, backup và kiểm thử khôi phục.
- Cơ chế upload giới hạn hợp lý ở backend; hiện multer cho product đặt `500 * 1024 * 1024`.

## 4. Vấn đề và rủi ro

| Mức độ | Vấn đề và bằng chứng | Tác động |
|---|---|---|
| **Cao** | `server/src/routes/products.routes.js`: `/api/upload-image`, `/api/edit-product`, `/api/delete-product` không gắn `authAdmin`; trong khi `/api/add-product` có `authAdmin`. | Có thể cho phép người không có quyền gọi API upload/sửa/xóa nếu controller không tự kiểm tra. Cần xác minh ngay bằng test request. |
| **Cao** | `server/src/controllers/users.controller.js`: token OTP dùng secret literal `"123456"` ở cả `jwt.sign` và `jwt.verify`. | Secret dễ đoán, có thể giả mạo cookie reset password; phải chuyển sang secret env mạnh và rotate. |
| **Cao** | `server/src/routes/products.routes.js`: upload ảnh public; multer cho phép file tới 500 MB; `/api/upload-image` không có auth. | Rủi ro lạm dụng tài nguyên, upload trái phép và chi phí Cloudinary. |
| **Trung bình** | `client/src/store/Provider.jsx` giải mã user bằng `VITE_SECRET_CRYPTO`; frontend env phải được đưa vào bundle. | Đây không phải secret bảo mật thực sự; dữ liệu profile không nên dựa vào mã hóa client để bảo vệ. |
| **Trung bình** | `client/src/Components/MainHome/SlideHome/SlideHome.jsx` nhúng ảnh từ domain bên ngoài. | Phụ thuộc bên thứ ba, có thể lỗi hotlink, thay nội dung hoặc ảnh hưởng hiệu năng/CSP. |
| **Trung bình** | `client/src/Pages/CompareProduct/CompareProduct.jsx` có các tuyên bố giao hàng/bảo hành/giảm giá hard-code. | Nội dung business có thể sai theo sản phẩm và khó bảo trì. |
| **Trung bình** | `client/src/Pages/CompareProduct/CompareProduct.jsx` tải product lần đầu không catch lỗi; một số page chỉ `console.error`. | Người dùng có thể thấy màn hình rỗng khi API lỗi, khó chẩn đoán từ UI. |
| **Trung bình** | Frontend build tạo chunk JS khoảng 2,081 kB sau minify; Vite cảnh báo chunk >500 kB. | Tải ban đầu chậm, đặc biệt trên mạng di động; nên code-split route/admin. |
| **Trung bình** | Lint có 5 cảnh báo React Hook dependency. | Có thể dùng closure/state cũ hoặc gọi lại effect không đúng thời điểm. |
| **Thấp** | `client/src/App.jsx` import `./utils/chatbot` trong khi file là `Chatbot.jsx`; Windows không phân biệt hoa thường nhưng Linux thường có. | Có thể làm build/deploy thất bại trên môi trường Linux. |
| **Thấp** | `server/src/routes/users.routes.js` đăng ký `/api/login-google` hai lần. | Dễ gây nhầm lẫn khi bảo trì; route sau có thể không cần thiết. |
| **Thấp** | Backend có `console.log` trong controller/payment/mail và frontend có log lỗi trực tiếp. | Log production thiếu cấu trúc, có nguy cơ lộ dữ liệu vận hành và khó truy vết. |
| **Thấp** | `client/src/services/` không có implementation; README còn là tài liệu mẫu/sơ lược. | Tăng thời gian onboarding và dễ hiểu sai kiến trúc. |

Không thấy TODO/FIXME/HACK trong mã nguồn ứng dụng qua tìm kiếm; điều này không chứng minh mọi nghiệp vụ đã hoàn tất vì vẫn có chức năng thiếu UI và các rủi ro nêu trên.

## 5. Đề xuất bước tiếp theo

1. **P0 — Khóa API sản phẩm và upload** (S): thêm `authAdmin`, giới hạn MIME/kích thước ở backend, kiểm tra ownership/quyền và viết test request.
2. **P0 — Thay secret OTP hard-code** (S): dùng biến môi trường riêng, kiểm tra thiếu cấu hình bằng lỗi rõ ràng, vô hiệu token cũ sau triển khai.
3. **P0 — Test auth/checkout/coupon/tồn kho** (L): unit + integration với MongoDB test và mock cổng thanh toán.
4. **P1 — Hoàn thiện reset password frontend** (M): thêm route/form OTP + mật khẩu mới, trạng thái hết hạn và thông báo lỗi.
5. **P1 — Sửa 5 cảnh báo Hook và chuẩn hóa error state** (S): tránh stale closure, hiển thị lỗi/rỗng nhất quán thay vì chỉ console.
6. **P1 — Tách bundle theo route** (M): lazy-load admin, Chart.js, Ant Design phần cần thiết; đo lại Web Vitals.
7. **P1 — Loại bỏ business hard-code** (M): đưa chính sách giao hàng/bảo hành/ưu đãi vào dữ liệu quản trị hoặc cấu hình có version.
8. **P2 — Chuẩn hóa vận hành** (M): `.env.example` không chứa secret, README cài đặt, seed/migration, CI lint/build/test, logging có cấu trúc.
9. **P2 — Kiểm thử responsive và accessibility** (M): kiểm tra toàn bộ route ở mobile/tablet, alt ảnh, keyboard form và trang lỗi 404.

## 6. Câu hỏi cần làm rõ

1. `/api/forgot-password` theo nghiệp vụ chính thức là gửi mật khẩu mới hay gửi OTP để người dùng tự đặt mật khẩu? UI hiện mô tả “nhận mật khẩu mới”, còn backend có luồng OTP reset riêng.
2. Các endpoint upload/sửa/xóa sản phẩm có chủ ý public vì controller tự kiểm tra ở nơi khác, hay đây là thiếu `authAdmin`?
3. Thanh toán MoMo/VNPay đang dùng môi trường sandbox hay production; callback/signature và idempotency đã được kiểm thử với nhà cung cấp chưa?
4. Chính sách giao hàng, bảo hành, giảm giá phụ kiện trong trang so sánh có áp dụng toàn hệ thống hay chỉ là nội dung mẫu?
5. Có yêu cầu hỗ trợ guest checkout không? `authUser` tạo guest session, nhưng một số route đặt hàng yêu cầu user đã đăng ký.
6. Dữ liệu user trả về sau `/api/auth` có được phép chứa trường nào ở client; có yêu cầu ẩn thông tin nhạy cảm không?
7. Thư mục `server/src/controllers/context/` đang là untracked trong Git tại thời điểm khảo sát; có phải tài liệu cần commit hay file tạm?
8. Môi trường triển khai mục tiêu có Linux không? Nếu có, cần chuẩn hóa chữ hoa/thường tên file import trước khi deploy.


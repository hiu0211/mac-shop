# Context Module: Users (Người dùng & Xác thực tài khoản)

File tài liệu này giải thích chi tiết về luồng hoạt động, kiến trúc kỹ thuật và luồng nghiệp vụ của module **Users** trong hệ thống `mac-shop`, dựa trên file chính [users.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/users.controller.js) cùng các file liên quan.

---

## 1. Tổng quan module

### Mục đích nghiệp vụ (Business Purpose)
Module **Users** chịu trách nhiệm quản lý toàn bộ hệ thống tài khoản, xác thực phân quyền và bảo mật cho cửa hàng:
- Xác thực & Đăng nhập đa phương thức: Đăng nhập bằng Email/Password, Google OAuth (`loginGoogle`), Đăng nhập trang Admin (`loginAdmin`).
- Quản lý Session & Token: Phát hành JWT `token` (15 phút) và `refreshToken` (1 ngày) lưu trữ trong HTTP-Only Cookie.
- Đồng bộ Giỏ hàng khi đăng nhập (`mergeGuestCartToUser`): Tự động gộp danh sách sản phẩm trong giỏ hàng Guest (tạo trước khi đăng nhập) vào giỏ hàng chính của User ngay sau khi đăng nhập/đăng ký thành công.
- Quên mật khẩu & Bảo mật: Khôi phục mật khẩu qua Email (`forgotPassword`) sử dụng mật khẩu ngẫu nhiên hoặc mã OTP, bảo vệ chống user enumeration và rà quét bằng rate limiter.
- Quản trị tài khoản (Admin User Management): Quản trị viên xem danh sách người dùng, thống kê hệ thống (`getAdminStats`), khởi tạo tài khoản mới (`createUser`), thay đổi quyền Admin (`updateUserRole`) và khóa/mở khóa tài khoản (`updateUserStatus`).

### Các Actor liên quan
- **Guest**: Đăng ký tài khoản mới, đăng nhập bằng Email/Google, quên mật khẩu.
- **Registered User**: Thay đổi thông tin cá nhân, cập nhật mật khẩu, lấy thông tin cá nhân mã hóa AES (`authUser`), đăng xuất.
- **Admin**: Đăng nhập Admin, xem dashboard thống kê doanh thu & đơn hàng (`getAdminStats`), quản lý danh sách người dùng, tạo tài khoản và khóa/mở khóa tài khoản.

---

## 2. Cấu trúc file & thư mục liên quan

| Loại file | Đường dẫn file | Vai trò |
| :--- | :--- | :--- |
| **Controller** | [users.controller.js](file:///e:/React%20+%20Node/mac-shop/server/src/controllers/users.controller.js) | Xử lý logic đăng ký/đăng nhập, gộp giỏ hàng guest, cấp phát cookie token, đặt lại mật khẩu, thống kê admin dashboard. |
| **Routes** | [users.routes.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/users.routes.js) <br> [index.js](file:///e:/React%20+%20Node/mac-shop/server/src/routes/index.js) | Định tuyến các API authentication, user profile và admin management; bọc rate limiter (`forgotPasswordLimiter`). |
| **Models** | `server/src/models/users.model.js` | Schema người dùng (`fullName`, `email`, `password`, `phone`, `isAdmin`, `isActive`, `typeLogin`, `vipTier`...). |
| | `server/src/models/apiKey.model.js` | Schema lưu khóa API Key xác thực session. |
| | `server/src/models/otp.model.js` | Schema lưu mã OTP quên mật khẩu. |
| **Services / Utils** | `server/src/services/tokenSevices.js` | Service khởi tạo JWT Token, Refresh Token, ApiKey và verify token. |
| | `server/src/services/mailService.js` | Service gửi email mật khẩu mới cho tài khoản vừa tạo hoặc reset password. |
| | `server/src/services/vipTierService.js` | Service tự động cập nhật hạng VIP theo tổng chi tiêu năm. |

---

## 3. Luồng nghiệp vụ (Business Flow)

### 3.1. Đăng ký & Đăng nhập (Register / Login / LoginGoogle)
1. **Xác thực Thông tin**: Kiểm tra định dạng Email, SĐT và mật khẩu mã hóa bằng `bcrypt`.
2. **Quản lý Cookie & Token**:
   - Khi đăng nhập thành công, phát hành JWT `token` (sống 15 phút) và `refreshToken` (sống 1 ngày).
   - Thiết lập các HTTP-Only Cookie (`token`, `refreshToken`, `logged`).
3. **Gộp Giỏ hàng Guest (`mergeGuestCartToUser`)**:
   - *Rule nghiệp vụ quan trọng*: Lấy `guestId` từ cookie hoặc header `x-guest-id`.
   - Tìm giỏ hàng tạm `modelCart.findOne({ userId: guestId })`.
   - Nếu có, hợp nhất từng sản phẩm trong giỏ tạm vào giỏ của User (`userCart`). Cập nhật lại số lượng và tính lại tổng tiền. Xóa giỏ tạm sau khi gộp thành công.

---

### 3.2. Quên mật khẩu & Khôi phục (`forgotPassword`)
1. Client gửi `email`. Bọc qua middleware `forgotPasswordLimiter` để chống Spam/Brute-force.
2. Ghi vết log audit request qua `logForgotPasswordRequest`.
3. Tra cứu user trong DB:
   - Nếu tài khoản tạo bằng Google (`typeLogin === 'google'`), từ chối và yêu cầu dùng Đăng nhập bằng Google.
   - Nếu user tồn tại: Sinh mật khẩu ngẫu nhiên 12 ký tự, hash bằng bcrypt và lưu DB. Gửi email chứa mật khẩu mới cho người dùng.
   - Nếu user **không** tồn tại: Chạy `setTimeout(250ms)` để tạo độ trễ giả lập nhằm ngăn ngừa lỗi lộ thông tin email (Chống User Enumeration Attack / Timing Attack). Trả về cùng một thông báo thành công.

---

### 3.3. Thống kê Dashboard Quản trị (`getAdminStats`)
Dành cho Admin xem báo cáo tổng quan:
1. Đếm tổng số người dùng trong hệ thống (`totalUsers`).
2. Sử dụng MongoDB Aggregation Pipeline (`$facet`) trên collection `payments`:
   - Phân loại đơn hàng theo trạng thái (`pending`, `shipping`, `delivered`, `cancelled`).
   - Doanh thu ngày hôm nay (`todayRevenue`).
   - Doanh thu & số lượng đơn hàng 7 ngày gần nhất (`weeklyRevenue`).
   - Danh sách 10 đơn hàng mới nhất kèm thông tin khách hàng.

---

### 3.4. Quản lý Người dùng & Phân quyền (`updateUserRole` / `updateUserStatus`)
1. **Tạo tài khoản Admin/Staff (`createUser`)**: Admin tạo tài khoản mới cho nhân viên. Mật khẩu được sinh ngẫu nhiên và gửi tự động qua email.
2. **Cập nhật Quyền (`updateUserRole`)**: Thay đổi cờ `isAdmin` (`true`/`false`).
   - *Bảo vệ nghiệp vụ*: Chặn không cho Admin tự hạ quyền của chính mình (`id === req.user.id`).
3. **Khóa / Mở khóa Tài khoản (`updateUserStatus`)**:
   - Đổi trạng thái `isActive`. Chặn Admin tự khóa tài khoản của chính mình.
   - Nếu tài khoản bị khóa (`isActive: false`), tự động xóa toàn bộ `apiKey` hiện có để đăng xuất người dùng khỏi tất cả thiết bị ngay lập tức.

---

## 4. Luồng kỹ thuật (Technical Flow)

### Request Lifecycle
```text
Client Request (Credentials / Token)
   │
   ▼
[routes/users.routes.js] ──(authUser / authAdmin)──► [controllers/users.controller.js]
                                                                  │
         ┌────────────────────────────────────────────────────────┼────────────────────────────────────────────────────────┐
         ▼                                                        ▼                                                        ▼
[models/users.model]                                    [services/tokenSevices.js]                                [services/mailService.js]
(User Account DB)                                     (JWT & Cookie Generator)                                  (Send Password Email)
```

---

### Danh sách API Endpoints

| Method | Endpoint Path | Middlewares | Input chính | Output tóm tắt |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/register` | *(Public)* | Body: `fullName`, `email`, `password`, `phone` | JWT Token + Set Cookies (Status 201) |
| `POST` | `/api/login` | *(Public)* | Body: `email`, `password` | JWT Token + Gộp Giỏ hàng Guest |
| `POST` | `/api/admin/login` | *(Public)* | Body: `email`, `password` | Login cho tài khoản Admin |
| `POST` | `/api/login-google` | *(Public)* | Body: `credential` (Google Credential JWT) | Đăng nhập/Đăng ký tài khoản Google |
| `POST` | `/api/auth/forgot-password` | `forgotPasswordLimiter` | Body: `email` | Sinh pass mới + Gửi mail khôi phục |
| `GET` | `/api/auth` | `authUser`, `requireRegisteredUser` | Token Cookie | Đọc User Profile mã hóa AES |
| `GET` | `/api/logout` | `authUser`, `requireRegisteredUser` | Token Cookie | Clear Token Cookies & Xóa ApiKey |
| `GET` | `/api/refresh-token` | *(Public)* | RefreshToken Cookie | Cấp mới Access Token (15m) |
| `POST` | `/api/change-password` | `authUser`, `requireRegisteredUser` | Body: `oldPassword`, `newPassword` | Thông báo cập nhật mật khẩu thành công |
| `GET` | `/api/get-admin-stats` | `authAdmin` | Token Cookie Admin | Metadata Báo cáo thống kê Dashboard |
| `GET` | `/api/get-all-users` | `authAdmin` | Token Cookie Admin | Danh sách người dùng + VIP Tier |
| `POST` | `/api/admin/create-user` | `authAdmin` | Body: `fullName`, `email`, `phone`, `isAdmin` | Tạo User mới + Gửi Mail mật khẩu |
| `PATCH` | `/api/update-user-role` | `authAdmin` | Body: `id`, `isAdmin` | Cập nhật cờ quản trị viên |
| `PATCH` | `/api/update-user-status` | `authAdmin` | Body: `id`, `isActive` | Khóa / Mở khóa tài khoản |

---

## 5. Điểm cần lưu ý khi Maintain & Mở rộng

> [!WARNING]
> **Tài khoản Google Login**
> Tài khoản tạo bằng Google (`typeLogin === 'google'`) sẽ không có mật khẩu. Do đó, các API `login` thông thường và `forgotPassword` sẽ chủ động chặn và yêu cầu người dùng sử dụng nút "Đăng nhập bằng Google".

> [!IMPORTANT]
> **Bảo vệ Chống Tự Khóa / Hạ Quyền**
> Trong các API `updateUserRole` và `updateUserStatus`, luôn có logic kiểm tra `id === req.user.id`. Tuyệt đối không xóa logic này để tránh trường hợp Admin vô tình tự khóa tài khoản hoặc tự hạ quyền quản trị của chính mình.

> [!NOTE]
> **Cập nhật Hạng VIP Tự động**
> Trong các hàm `authUser` và `getAllUser`, controller luôn gọi `ensureCurrentYearUserTier(user)` để tính toán lại hạng VIP dựa trên tổng chi tiêu trong năm hiện tại trước khi trả kết quả về cho client.

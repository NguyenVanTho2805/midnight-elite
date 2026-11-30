# TACH-QUAN-DAY — tách người quản và người dạy (30/11/2026)

Chủ (anh Thọ) yêu cầu: "người quản trị làm tốt công việc quản trị, người dạy làm tốt công việc dạy, đủ chức năng đủ quyền cho người dạy".

## Vấn đề

- Quản trị trung tâm (`admin_super`, `admin_content`) là **chủ của mọi lớp** ở tầng lớp: soạn bài, điểm danh, chấm, xem và sửa học phí, xem SĐT học sinh và phụ huynh của mọi giáo viên.
- Menu quản trị lẫn công cụ dạy học. "Học vụ → Lớp / Đề thi" là đúng trang soạn của gia sư. "Lớp ôn → Điểm danh" là việc đứng lớp.
- Dữ liệu thật ngày 30/11: cả 6 lớp KiN do tài khoản quản trị làm chủ; 1 tài khoản gia sư, 0 lớp.

## Quyết định của chủ (30/11/2026)

| # | Câu hỏi | Chốt |
|---|---|---|
| 1 | Quản trị ở lớp KHÔNG phải của mình | **Xem + xử lý**: xem lớp, danh sách học sinh, nội dung; xử lý vi phạm; chuyển chủ lớp. Không soạn, không điểm danh, không chấm, không sửa nội dung của giáo viên. |
| 2 | Học phí và SĐT học sinh, phụ huynh lớp người khác | **Quyền hỗ trợ có thời hạn**: bình thường quản trị không thấy. Giáo viên mở 48 giờ (thu hồi được). Quản trị cấp 1 mở khẩn 24 giờ: bắt buộc lý do, báo chủ lớp ngay. Mọi lần mở và thu hồi ghi nhật ký. |
| 3 | Quản trị cũng đứng lớp | **Cùng tài khoản**: dạy lớp mình ở `midnightelite-edu.com/lop-cua-toi` với đủ quyền chủ lớp; quản trị ở `admin.midnightelite-edu.com`. |
| 4 | Lớp ôn | Việc đứng lớp (điểm danh, link record) làm ở khu dạy `/lop-cua-toi/lop-on`. Trang quản trị giữ việc quản lý. |

## Quy tắc

Vai trong một lớp (`src/lib/courseAccess.ts`, `src/lib/courseAccessServer.ts`), xét theo thứ tự:

1. `owner`: chủ lớp, **kể cả khi tài khoản là quản trị**.
2. `co_teacher` / `subject_teacher`: như cũ.
3. Quản trị trung tâm có dòng `CourseSupportGrant` còn hiệu lực áp cho mình ⇒ `admin`: quyền như chủ lớp, nhãn "Quản trị đang hỗ trợ".
4. Quản trị trung tâm còn lại ⇒ **`quan_tri`** (mới): chỉ có `course.view`, `roster.view`, `community.moderate`.

`quan_tri` không có tiền, liên hệ, soạn, điểm danh, chấm, quản lý học sinh. Bản lớp và dòng học viên bị lọc bỏ cột tiền và cột liên hệ (`redactCourseForRole`, `redactContactRow`).

`ownsResource` (`src/lib/auth-guard.ts`): quản trị trung tâm chỉ **sửa** nội dung của chính mình hoặc của trung tâm (`ownerId = null`). Đường **đọc** dùng `canViewOwnedResource`: quản trị xem mọi nội dung. Sáu route đọc đề thi đã đổi sang `canViewOwnedResource`. Xuất điểm danh và khung giờ giữ `ownsResource`, vì đó là việc dạy.

Khu dạy của quản trị (danh sách lớp, thanh "Lớp của bạn", Hộp việc, Sổ điểm) chỉ còn lớp mình dạy, cộng lớp đang hỗ trợ (`supportedCourseIds`). Không còn "mọi lớp". Mọi lớp xem ở `/admin/khoa-hoc`.

## Quyền hỗ trợ có thời hạn

Bảng mới `CourseSupportGrant`, chỉ thêm, không đụng bảng cũ.

| | Giáo viên mở (`giao_vien_mo`) | Mở khẩn (`khan_cap`) |
|---|---|---|
| Ai mở | Chủ lớp (Cài đặt lớp → **Quản trị hỗ trợ**) | Quản trị cấp 1 (`MANAGE_ADMINS`), khối đầu trang lớp ở khu quản trị |
| Áp cho | Mọi quản trị trung tâm (`granteeId = null`) | Chỉ người mở |
| Thời hạn | 48 giờ; mở lại = gia hạn (thu dòng cũ) | 24 giờ; còn hạn thì không mở chồng (409) |
| Lý do | Tuỳ chọn (rỗng ⇒ câu mặc định) | Bắt buộc 20–500 ký tự |
| Báo | — | Thông báo cho chủ lớp, không chép lý do, không tên, không số tiền |
| Thu hồi | Chủ lớp: mọi dòng. Quản trị: dòng đang áp cho mình | như bên trái |

API:
- `GET/POST/DELETE /api/tutor/lop/[courseId]/ho-tro-quan-tri`
- `POST /api/admin/khoa-hoc/[id]/ho-tro-khan`

Nhật ký: `support_grant.open`, `support_grant.revoke` (chỉ mã dòng, loại, số giờ; không chép lý do).

## Thêm sau lượt rà (30/11)

- **Lớp không có chủ** (lớp của trung tâm): quản trị trung tâm như chủ lớp. Không có giáo viên để mở quyền hỗ trợ, nếu để "chỉ xem" thì không ai quản được. Khớp `ownsResource`.
- **Kiểm duyệt đánh giá khoá học** (`/api/admin/reviews/[id]`) là việc quản trị: quản trị trung tâm duyệt mọi lớp (`canModerateOwnedResource`).
- **Lưới khung giờ** (`/api/tutor/khung-gio`): không truyền lớp thì chỉ vẽ lớp của mình. Một lớp người khác: quản trị xem được (chỉ đọc giờ).
- **Danh sách ở khu dạy** dùng chung `managedCourseIds` (lớp đang hỗ trợ + lớp của trung tâm). Hộp việc thêm lớp của trung tâm, không thêm lớp đang hỗ trợ.
- **Trang lớp ở khu quản trị:** nút "Mở lớp trong vỏ gia sư" và tự chuyển tab chỉ dành cho người dạy lớp đó.
- **Thông báo hỗ trợ khẩn** mở thẳng mục "Quản trị hỗ trợ" (`?tab=cai-dat&muc=ho-tro`).

## Giao diện đã đổi

- **Cài đặt lớp:** thêm mục "Quản trị hỗ trợ" (`HoTroQuanTri.tsx`).
- **Trang lớp ở khu quản trị:** khối "Chế độ chỉ xem / Bạn đang có quyền hỗ trợ đến…" và nút "Mở hỗ trợ khẩn" (`HoTroKhanPanel.tsx`).
- **Khu dạy:** quản trị mở lớp người khác khi chưa có quyền ⇒ màn "Lớp này của giáo viên khác", có nút "Xem ở trang quản trị".
- **Thanh quản trị, Lớp ôn:** bỏ mục "Điểm danh". Chủ lớp ôn thấy mục "Lớp ôn" ở khu dạy và điểm danh mọi môn ở đó.

## Chưa làm (đợt sau)

- Quyền hỗ trợ đã phủ: mọi route đi qua `requireCourseAccess`, cộng các route cũ theo lớp dùng `ownsCourseOrSupports`: sửa lớp, đơn giá / học phí tháng / phí khác, mã mời, điểm buổi, Zalo buổi, xuất điểm danh, tải video.
- **Chưa phủ:** `sessionBookServer.ts` (sổ buổi; một trong 5 tệp tiền khoá, không được sửa). Quản trị đang hỗ trợ chưa sửa sổ buổi được; quản trị chỉ xem bị chặn, đúng quyết định.
- **Đề thi** (`Exam.ownerId`) không gắn quyền hỗ trợ: quản trị xem được, không sửa đề của gia sư.
- **Nhân bản lớp và xoá lớp:** chỉ chủ lớp, kể cả khi đang hỗ trợ.
- Trang lớp ở khu quản trị (`admin/khoa-hoc/[id]`) vẫn hiện nút sửa khi quản trị ở chế độ chỉ xem. Bấm lưu ⇒ máy chủ từ chối (403); khối đầu trang đã nói rõ. Ẩn hẳn nút cần tách tệp lớn (BU-02).
- "Hôm nay" và "Buổi học" của Lớp ôn vẫn ở trang quản trị (có việc quản lý: hạn học thử, gia hạn, lịch buổi). Nút "Điểm danh" trong hai trang đó vẫn mở trang điểm danh của khu quản trị.
- Một tài khoản giữ hai vai (vừa `admin_super` vừa hiện là gia sư trên sàn) cần sửa `permissions.ts`; chưa làm.

## Test

- **Thuần:** `t-course-access-lib.ts`, thêm cột `quan_tri` (34 × 5 ô) và các ca quyền hỗ trợ (381/381); `t-class-routes-lib.ts` (75/75).
- **API (máy chủ dev + DB riêng):**
  - `t-tach-quan-day.ts` (mới).
  - `t-so-diem.ts`, `t-trial-access.ts`: đổi kết quả mong đợi. Quản trị chỉ xem ⇒ 403; đang hỗ trợ ⇒ được.

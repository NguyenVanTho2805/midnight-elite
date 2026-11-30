// TACH-QUAN-DAY (30/11/2026) — tách người QUẢN và người DẠY (đặc tả docs/kin/phong-ban/dac-ta/TACH-QUAN-DAY.md). Máy chủ dev + DB riêng, wipe() ở đầu.
//   1. Quản trị ở lớp người khác = "chỉ xem": xem lớp được; học phí / sửa lớp / xác nhận học sinh bị chặn; khu dạy chỉ còn lớp mình dạy.
//   2. Quản trị dạy lớp của mình = chủ lớp đủ quyền (không phải "quản trị").
//   3. Giáo viên mở quyền hỗ trợ 48 giờ ⇒ quản trị như chủ lớp; thu hồi ⇒ về chỉ xem ngay; dòng hết hạn ⇒ không áp.
//   4. Quản trị cấp 1 mở hỗ trợ khẩn: cần MANAGE_ADMINS + lý do ≥ 20 ký tự, chỉ áp cho chính người mở, chủ lớp được báo (thông báo không chép lý do), không chồng dòng.
// Ca phá (bẻ X thì ca Y đỏ):
//   (a) loadCourseAccess trả "admin" cho mọi quản trị như cũ       → "chỉ xem: học phí lớp người khác → 403" đỏ
//   (b) ownsResource cho quản trị sửa mọi lớp như cũ               → "chỉ xem: sửa tên lớp người khác → 403" đỏ
//   (c) bỏ kiểm owner TRƯỚC isCenter                                → "quản trị dạy lớp mình: học phí lớp mình qua cổng" đỏ
//   (d) supportGrantCovers bỏ kiểm granteeId                        → "khẩn của SA không áp cho SC" đỏ
//   (e) openEmergencyGrant chép lý do vào thông báo                 → "thông báo không chép lý do" đỏ
// Chạy: source tools/local-e2e/env.sh && npx tsx tools/local-e2e/t-tach-quan-day.ts
import { prisma } from "@/lib/prisma";
import { api, mkTutor, mkSuper, mkUser, mkCourse, wipe, check, section, done } from "./h";

(async () => {
  await wipe();
  const T = await mkTutor("Cô Lan"), SA = await mkSuper("Quản trị cấp 1"), SC = await mkUser({ name: "Quản trị nội dung", role: "admin", adminRole: "admin_content" });
  const C = await mkCourse(T.id, { name: "Toán 9 của cô Lan" }), CA = await mkCourse(SA.id, { name: "Lý 9 do quản trị dạy" });
  const hp = (id: string, as: typeof SA) => api("GET", `/api/tutor/lop/${id}/bang-hoc-phi`, { as });
  const ht = (id: string) => `/api/tutor/lop/${id}/ho-tro-quan-tri`;
  const khan = (id: string) => `/api/admin/khoa-hoc/${id}/ho-tro-khan`;
  const passedGate = (s: number) => s !== 401 && s !== 403 && s !== 404; // bảng học phí trả 409 NOT_SHEET_MODE khi lớp không tính theo bảng: đã qua cổng quyền

  section("1 · Quản trị ở lớp người khác = chỉ xem");
  check("chỉ xem: xem lớp người khác (GET /api/courses/[id]) → 200", (await api("GET", `/api/courses/${C.id}`, { as: SA })).status === 200);
  const hpNo = await hp(C.id, SA);
  check("chỉ xem: học phí lớp người khác → 403", hpNo.status === 403, hpNo.status);
  const edit = await api("PATCH", `/api/courses/${C.id}`, { as: SA, body: { name: "Đổi tên trộm" } });
  check("chỉ xem: sửa tên lớp người khác → 403, tên giữ nguyên", edit.status === 403 && (await prisma.course.findUnique({ where: { id: C.id } }))?.name === "Toán 9 của cô Lan", edit.status);
  check("chỉ xem: đơn giá học phí lớp người khác (route theo ownsResource) → 403", (await api("POST", `/api/courses/${C.id}/fee-rates`, { as: SA, body: { action: "preview_class", rate: 180000, effectiveFrom: new Date().toISOString().slice(0, 10) } })).status === 403);
  const st = await mkUser({ name: "Học sinh đánh giá" });
  const rvw = await prisma.courseReview.create({ data: { userId: st.id, courseId: C.id, rating: 5, comment: "hay" } });
  const mod = await api("PATCH", `/api/admin/reviews/${rvw.id}`, { as: SC, body: { status: "approved" } });
  check("kiểm duyệt là việc quản trị: admin_content duyệt đánh giá lớp người khác → 200", mod.status === 200 && (await prisma.courseReview.findUnique({ where: { id: rvw.id } }))?.status === "approved", mod.status);
  const list = await api("GET", "/api/tutor/lop", { as: SA });
  check("khu dạy của quản trị: chỉ lớp mình dạy (scope own, không có lớp cô Lan)", list.status === 200 && list.json.scope === "own" && list.json.rows.length === 1 && list.json.rows[0].id === CA.id, list.json?.rows?.map((r: { id: string }) => r.id));
  const g0 = await api("GET", ht(C.id), { as: SA });
  check("quản trị xem được danh sách quyền hỗ trợ (rỗng), không mở được", g0.status === 200 && g0.json.grants.length === 0 && g0.json.canOpen === false);
  check("quản trị không tự mở quyền 'giáo viên mở' → 403", (await api("POST", ht(C.id), { as: SA, body: {} })).status === 403);

  section("2 · Quản trị dạy lớp của mình = chủ lớp");
  check("quản trị dạy lớp mình: học phí lớp mình qua cổng", passedGate((await hp(CA.id, SA)).status));
  check("quản trị dạy lớp mình: sửa tên lớp mình → 200", (await api("PATCH", `/api/courses/${CA.id}`, { as: SA, body: { name: "Lý 9 (đổi)" } })).status === 200);
  check("quản trị dạy lớp mình: mở được mục quyền hỗ trợ với vai chủ (canOpen)", (await api("GET", ht(CA.id), { as: SA })).json?.canOpen === true);

  section("2b · Lớp của trung tâm (không chủ) và lưới khung giờ");
  // Ca phá: bỏ nhánh `!course.ownerId` trong loadCourseAccess ⇒ hai ca đầu đỏ (lớp không ai quản được).
  const CZ = await mkCourse(null, { name: "Lớp của trung tâm" });
  check("lớp không chủ: quản trị trung tâm như chủ lớp (học phí qua cổng)", passedGate((await hp(CZ.id, SC)).status));
  check("lớp không chủ hiện trong khu dạy của quản trị", (await api("GET", "/api/tutor/lop", { as: SC })).json?.rows?.some((r: { id: string }) => r.id === CZ.id));
  check("lớp không chủ: gia sư vẫn không vào được (403)", (await hp(CZ.id, T)).status === 403);
  await prisma.classSchedule.create({ data: { courseId: C.id, dayOfWeek: 2, startTime: "19:00", endTime: "20:00" } });
  await prisma.classSchedule.create({ data: { courseId: CA.id, dayOfWeek: 3, startTime: "19:00", endTime: "20:00" } });
  const kg = await api("GET", "/api/tutor/khung-gio", { as: SA });
  const kgIds = new Set(JSON.stringify(kg.json ?? {}).match(/lop-[a-z0-9-]+/g) ?? []);
  check("lưới khung giờ của quản trị (không courseId): chỉ lớp của mình, không có lớp cô Lan", kg.status === 200 && kgIds.has(CA.id) && !kgIds.has(C.id), [...kgIds]);
  check("khung giờ một lớp người khác (có courseId): quản trị xem được (chỉ đọc giờ)", (await api("GET", `/api/tutor/khung-gio?courseId=${C.id}`, { as: SA })).status === 200);

  section("3 · Giáo viên mở quyền hỗ trợ 48 giờ");
  const op = await api("POST", ht(C.id), { as: T, body: { reason: "Bảng học phí tháng 11 tính sai, nhờ kiểm" } });
  check("chủ lớp mở → 200, hạn ~48 giờ", op.status === 200 && Math.abs(new Date(op.json.expiresAt).getTime() - Date.now() - 48 * 3_600_000) < 120_000, op.json);
  check("đang hỗ trợ: admin_super qua cổng học phí", passedGate((await hp(C.id, SA)).status));
  check("đang hỗ trợ: admin_content cũng qua (mở cho cả đội)", passedGate((await hp(C.id, SC)).status));
  check("đang hỗ trợ: route đơn giá học phí (ownsResource cũ) cũng qua cổng", passedGate((await api("POST", `/api/courses/${C.id}/fee-rates`, { as: SA, body: { action: "preview_class", rate: 180000, effectiveFrom: new Date().toISOString().slice(0, 10) } })).status));
  const lst = await api("GET", "/api/tutor/lop", { as: SA });
  check("khu dạy hiện thêm lớp đang hỗ trợ", lst.json.rows.some((r: { id: string }) => r.id === C.id));
  const re = await api("POST", ht(C.id), { as: T, body: {} });
  check("mở lại = gia hạn: chỉ còn MỘT dòng 'giáo viên mở' còn hiệu lực", re.status === 200 && (await prisma.courseSupportGrant.count({ where: { courseId: C.id, kind: "giao_vien_mo", revokedAt: null } })) === 1);
  const rv = await api("DELETE", `${ht(C.id)}?id=${re.json.id}`, { as: T });
  check("chủ lớp thu hồi → 200; quản trị về chỉ xem ngay (403)", rv.status === 200 && (await hp(C.id, SA)).status === 403, rv.status);
  check("thu hồi lần nữa → 404 (không còn hiệu lực)", (await api("DELETE", `${ht(C.id)}?id=${re.json.id}`, { as: T })).status === 404);
  await prisma.courseSupportGrant.create({ data: { courseId: C.id, kind: "giao_vien_mo", grantedById: T.id, reason: "cũ", expiresAt: new Date(Date.now() - 60_000) } });
  check("dòng đã hết hạn ⇒ không áp (403)", (await hp(C.id, SA)).status === 403);

  section("4 · Quản trị cấp 1 mở hỗ trợ khẩn");
  check("admin_content không mở khẩn được (thiếu MANAGE_ADMINS) → 403", (await api("POST", khan(C.id), { as: SC, body: { reason: "Phụ huynh khiếu nại, giáo viên không nghe máy" } })).status === 403);
  check("gia sư không mở khẩn được → 403", (await api("POST", khan(C.id), { as: T, body: { reason: "Phụ huynh khiếu nại, giáo viên không nghe máy" } })).status === 403);
  const short = await api("POST", khan(C.id), { as: SA, body: { reason: "gấp" } });
  check("lý do < 20 ký tự → 400 REASON", short.status === 400 && short.json.code === "REASON", short.json);
  check("lớp của chính mình → 400 OWN_CLASS", (await api("POST", khan(CA.id), { as: SA, body: { reason: "Phụ huynh khiếu nại, giáo viên không nghe máy" } })).json?.code === "OWN_CLASS");
  const SECRET = "Phụ huynh em Minh khiếu nại học phí 1.200.000đ";
  const k = await api("POST", khan(C.id), { as: SA, body: { reason: SECRET } });
  check("mở khẩn → 200, hạn ~24 giờ", k.status === 200 && Math.abs(new Date(k.json.expiresAt).getTime() - Date.now() - 24 * 3_600_000) < 120_000, k.json);
  check("khẩn của SA: SA qua cổng học phí", passedGate((await hp(C.id, SA)).status));
  check("khẩn của SA không áp cho SC (vẫn 403)", (await hp(C.id, SC)).status === 403);
  check("mở khẩn lần hai khi còn hạn → 409", (await api("POST", khan(C.id), { as: SA, body: { reason: SECRET } })).status === 409);
  const nt = await prisma.notification.findMany({ where: { userId: T.id, type: "support_grant_emergency" } });
  check("chủ lớp nhận đúng một thông báo", nt.length === 1, nt.length);
  check("thông báo không chép lý do, không tên học sinh, không số tiền", nt.length === 1 && !nt[0].message.includes("Minh") && !nt[0].message.includes("1.200.000") && !nt[0].title.includes("Minh"));
  const gl = await api("GET", ht(C.id), { as: T });
  check("chủ lớp thấy dòng khẩn kèm lý do (để quyết thu hồi)", gl.status === 200 && gl.json.grants.length === 1 && gl.json.grants[0].kind === "khan_cap" && gl.json.grants[0].reason === SECRET);
  check("SC không kết thúc được dòng khẩn của SA → 403", (await api("DELETE", `${ht(C.id)}?id=${k.json.id}`, { as: SC })).status === 403);
  check("SA tự kết thúc dòng khẩn của mình → 200, về chỉ xem", (await api("DELETE", `${ht(C.id)}?id=${k.json.id}`, { as: SA })).status === 200 && (await hp(C.id, SA)).status === 403);

  section("6 · Trang dẫn đúng đích theo vai (khu dạy /lop-cua-toi)");
  const page = async (path: string, as: typeof SA) => { const r = await api("GET", path, { as }); return { s: r.status, t: r.text }; };
  const pC = await page(`/lop-cua-toi/quan-lop/${C.id}`, SA);
  check("quản trị (chỉ xem) mở lớp cô Lan ở khu dạy → màn 'Lớp này của giáo viên khác' + nút sang trang quản trị, không lộ tên lớp", pC.s === 200 && pC.t.includes(`data-class-gate="quan-tri"`) && pC.t.includes("data-class-gate-admin") && !pC.t.includes("Toán 9 của cô Lan"), pC.s);
  const pT = await page(`/lop-cua-toi/quan-lop/${C.id}`, T);
  check("chủ lớp mở lớp mình → vào lớp (không màn chặn)", pT.s === 200 && !pT.t.includes("data-class-gate=") && pT.t.includes("Toán 9 của cô Lan"), pT.s);
  const pA = await page(`/lop-cua-toi/quan-lop/${CA.id}`, SA);
  check("quản trị mở lớp CỦA MÌNH ở khu dạy → vào lớp như chủ", pA.s === 200 && !pA.t.includes("data-class-gate=") && pA.t.includes("Lý 9"), pA.s);
  const pg6 = await prisma.courseSupportGrant.create({ data: { courseId: C.id, kind: "giao_vien_mo", grantedById: T.id, reason: "test trang", expiresAt: new Date(Date.now() + 3_600_000) } });
  const pCg = await page(`/lop-cua-toi/quan-lop/${C.id}`, SA);
  check("quản trị đang hỗ trợ mở lớp cô Lan → vào lớp (không màn chặn)", pCg.s === 200 && !pCg.t.includes("data-class-gate=") && pCg.t.includes("Toán 9 của cô Lan"), pCg.s);
  const pSet = await page(`/lop-cua-toi/quan-lop/${C.id}?tab=cai-dat&muc=ho-tro`, T);
  check("link trong thông báo khẩn (?tab=cai-dat&muc=ho-tro) mở đúng mục 'Quản trị hỗ trợ'", pSet.s === 200 && pSet.t.includes("data-ho-tro-quan-tri"), pSet.s);
  await prisma.courseSupportGrant.update({ where: { id: pg6.id }, data: { revokedAt: new Date() } });
  const pLop = await page("/lop-cua-toi/lop-on", SA);
  check("chủ lớp ôn (quản trị cấp 1) mở Lớp ôn ở khu dạy → trang điểm danh, không bị đẩy về /admin, không 'Chưa được phân công'", pLop.s === 200 && pLop.t.includes("Lớp ôn") && !pLop.t.includes("Chưa được phân công môn nào") && !/http-equiv="refresh"[^>]*\/admin/.test(pLop.t), pLop.s);
  const pSd = await page("/lop-cua-toi/so-diem", SA);
  // Lớp đầu danh sách của quản trị là lớp quản trị được quản lý (của mình / của trung tâm) ⇒ có quyền; lớp chưa học sinh thì hiện "Lớp chưa có học sinh" (không có bảng).
  check("sổ điểm của quản trị (khu dạy) mở được, không màn chặn quyền", pSd.s === 200 && pSd.t.includes("Sổ điểm") && !pSd.t.includes("Bạn không có quyền với sổ điểm của lớp này"), pSd.s);
  const pSdC = await page(`/lop-cua-toi/so-diem?lop=${C.id}`, SA);
  check("sổ điểm lớp cô Lan (quản trị chỉ xem) → báo không có quyền", pSdC.s === 200 && pSdC.t.includes("Bạn không có quyền với sổ điểm của lớp này"), pSdC.s);

  section("5 · Nhật ký");
  const logs = await prisma.auditLog.findMany({ where: { resourceId: C.id, action: { startsWith: "support_grant." } } });
  check("mở / thu hồi đều ghi nhật ký (≥ 3 mở, ≥ 2 thu)", logs.filter(l => l.action === "support_grant.open").length >= 3 && logs.filter(l => l.action === "support_grant.revoke").length >= 2, logs.map(l => l.action));
  check("nhật ký không chép lý do", logs.every(l => !JSON.stringify(l.metadata ?? {}).includes("Minh")));

  await done();
})().catch(e => { console.error("TEST CRASH", e); process.exit(1); });

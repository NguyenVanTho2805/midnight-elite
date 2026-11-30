import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission, isNextResponse, ownsResource, canViewOwnedResource } from "@/lib/auth-guard";
import { getSession } from "@/lib/session";
import { attachCourseBlock } from "@/lib/examNotifyServer";
import { PUBLIC_EXAM_CLOSED_CODE, PUBLIC_EXAM_CLOSED_MESSAGE } from "@/lib/features";
import { closedPublicExam } from "@/lib/publicExamGate";
import { PERMISSIONS } from "@/lib/permissions";
import { examPasswordPatch, withoutExamSecrets } from "@/lib/examPassword";
import { rootIdOf } from "@/lib/examVariantRoute";
import { classExamViewBlock } from "@/lib/examResultAccessServer";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });

  try {
    const { id } = await params;
    let exam = await prisma.exam.findUnique({
      where: { id },
      include: { _count: { select: { examQuestions: true } } },
    });
    if (!exam) return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    const isStaff = session.role === "admin";
    // BU-04: học sinh gõ id MÃ CON thì nhận đề GỐC (không lộ mã đề / số mã). Quản trị / gia sư xem đúng đề mình hỏi.
    if (!isStaff && exam.variantOfId) {
      const root = await prisma.exam.findUnique({ where: { id: rootIdOf(exam) }, include: { _count: { select: { examQuestions: true } } } });
      if (!root) return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
      exam = root;
    }
    // QZ-04: bản nháp chưa phát hành chỉ quản trị / gia sư thấy; học sinh gõ đúng địa chỉ cũng nhận 404 (không lộ tên bản nháp).
    // BU-04 rà soát: gia sư cũng là role "admin" (adminRole teacher) nên chỉ kiểm role là để gia sư B đọc được nháp của gia sư A (id là slug theo tên, đoán được) → thêm ownsResource.
    if (exam.isDraft && !(isStaff && canViewOwnedResource(session, exam.ownerId))) return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    // SCL-A (P2-7): đề gắn lớp chỉ người trong lớp mở được (gia sư lớp khác, học sinh lớp khác → 403). Quản trị trung tâm vẫn xem mọi đề.
    const viewBlock = await classExamViewBlock(session, exam);
    if (viewBlock) return NextResponse.json(viewBlock, { status: 403 });
    // DG (14/11/2026): thi thử công khai đang đóng (cờ THI_THU_CONG_KHAI) — em chưa từng làm đề này thì như không có đề (link trực tiếp cũ không mở được).
    // Em đã làm (có lượt hoặc có điểm) vẫn mở được để xem lại điểm của mình. Đề gắn lớp không bị ảnh hưởng.
    if (!isStaff && await closedPublicExam(exam)) {
      const variants = await prisma.exam.findMany({ where: { variantOfId: exam.id }, select: { id: true } });
      const ids = [exam.id, ...variants.map(v => v.id)];
      const [tried, scored] = await Promise.all([
        prisma.examAttempt.count({ where: { userId: session.userId, examId: { in: ids } } }),
        prisma.examResult.count({ where: { userId: session.userId, examId: { in: ids } } }),
      ]);
      if (tried + scored === 0) return NextResponse.json({ error: PUBLIC_EXAM_CLOSED_MESSAGE, code: PUBLIC_EXAM_CLOSED_CODE }, { status: 404 });
    }
    // Không bao giờ trả password thô qua API — chỉ báo có/không có mật khẩu.
    const { _count, variantNo, variantOfId, blueprintId, ...rest } = exam;
    return NextResponse.json({
      ...withoutExamSecrets(rest),
      ...(isStaff ? { variantNo, variantOfId, blueprintId } : {}), // học sinh không thấy dấu vết mã đề
      hasQuestions: _count.examQuestions > 0,
    });
  } catch (e) {
    console.error("[GET /api/exams/[id]]", e);
    return NextResponse.json({ error: "Lỗi hệ thống" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission(PERMISSIONS.MANAGE_CURRICULUM);
  if (isNextResponse(auth)) return auth;

  try {
    const { id } = await params;
    const existing = await prisma.exam.findUnique({ where: { id }, select: { ownerId: true, courseId: true } });
    if (!existing) return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    if (!ownsResource(auth, existing.ownerId)) {
      return NextResponse.json({ error: "Bạn không có quyền với đề thi này" }, { status: 403 });
    }

    const body   = await req.json();

    // Allowlist — không cho ghi đè id, code, participants, createdAt
    const allowed = ["title", "category", "date", "time", "duration", "questions",
                     "status", "azotaUrl", "active", "activeGuest", "guestCanTake", "courseId", "price",
                     "clusterScorePercents", "password", "showLeaderboard",
                     "answerVisibility", "hideAnswerForWrong", "totalPoints"];
    const data: Record<string, unknown> = {};
    for (const key of allowed) {
      if (key in body) data[key] = body[key];
    }

    // Rà soát 16/11 (P1): ĐỔI lớp thì gia sư chỉ được gắn vào lớp mình dạy. Gửi lại đúng lớp cũ (trình soạn lưu cả bộ cài đặt) thì không kiểm —
    // đề của đồng giảng gắn vào lớp đã giao cho chủ khác vẫn lưu được cài đặt khác.
    if ("courseId" in data && (data.courseId ?? null) !== existing.courseId) {
      const attachBlock = await attachCourseBlock(auth, data.courseId);
      if (attachBlock) return NextResponse.json({ error: attachBlock.error }, { status: attachBlock.status });
    }
    if (data.clusterScorePercents !== undefined && data.clusterScorePercents !== null) {
      const percents = data.clusterScorePercents;
      const valid = Array.isArray(percents) && percents.length === 4
        && percents.every(n => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 100);
      if (!valid) {
        return NextResponse.json({ error: "Thang % Đúng-Sai phải là mảng 4 số từ 0-100" }, { status: 400 });
      }
    }
    if (data.totalPoints !== undefined
        && !(typeof data.totalPoints === "number" && Number.isFinite(data.totalPoints) && data.totalPoints > 0)) {
      return NextResponse.json({ error: "Tổng điểm phải là số dương" }, { status: 400 });
    }
    if (data.answerVisibility !== undefined
        && !["never", "after_submit", "after_exam_ends"].includes(data.answerVisibility as string)) {
      return NextResponse.json({ error: "answerVisibility không hợp lệ" }, { status: 400 });
    }
    // QZ-14: không lưu mật khẩu thô — băm rồi ghi vào passwordHash (gửi chuỗi rỗng/null = bỏ mật khẩu; không gửi = giữ nguyên).
    if ("password" in data) Object.assign(data, await examPasswordPatch(data.password));

    const exam = await prisma.exam.update({ where: { id }, data });
    // Không bao giờ trả password thô qua API — chỉ báo có/không có mật khẩu.
    return NextResponse.json(withoutExamSecrets(exam));
  } catch (e) {
    console.error("[PUT /api/exams/[id]]", e);
    if (typeof e === "object" && e !== null && (e as { code?: string }).code === "P2025") {
      return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    }
    return NextResponse.json({ error: "Cập nhật đề thi thất bại" }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission(PERMISSIONS.MANAGE_CURRICULUM);
  if (isNextResponse(auth)) return auth;

  const { id } = await params;
  try {
    const existing = await prisma.exam.findUnique({ where: { id }, select: { ownerId: true } });
    if (!existing) return NextResponse.json({ error: "Không tìm thấy đề thi" }, { status: 404 });
    if (!ownsResource(auth, existing.ownerId)) {
      return NextResponse.json({ error: "Bạn không có quyền với đề thi này" }, { status: 403 });
    }

    // Đề đã có người làm: xoá sẽ kéo theo mất lượt làm, điểm và bảng xếp hạng của học sinh. Không cho xoá (cùng tinh thần "không sửa đè" của quiz).
    if ((await prisma.examAttempt.count({ where: { examId: id } })) > 0) {
      return NextResponse.json({ error: "Đề này đã có lượt làm nên không xoá được. Hãy tắt đề (không cho thi nữa) thay vì xoá.", code: "HAS_ATTEMPTS" }, { status: 409 });
    }

    await prisma.exam.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[DELETE /api/exams]", id, msg);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

// TACH-QUAN-DAY (30/11/2026) — quản trị cấp 1 mở HỖ TRỢ KHẨN cho chính mình vào lớp của giáo viên khác (giáo viên không liên lạc được, khiếu nại phụ huynh…).
//   POST { reason } (JSON, như mọi API khu quản trị) → { ok, id, expiresAt }
// Quyền: MANAGE_ADMINS (chỉ admin_super). Lý do bắt buộc ≥ 20 ký tự. 24 giờ, báo ngay cho chủ lớp, ghi AuditLog support_grant.open.
// Lớp của chính mình ⇒ 400 (đã là chủ lớp, không cần). Đang có quyền khẩn còn hạn ⇒ 409 (không chồng nhiều dòng).
// Thu hồi / xem danh sách: /api/tutor/lop/[courseId]/ho-tro-quan-tri (GET, DELETE).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission, isNextResponse } from "@/lib/auth-guard";
import { PERMISSIONS } from "@/lib/permissions";
import { normalizeSupportReason } from "@/lib/courseAccess";
import { unusableId } from "@/lib/courseAccessServer";
import { openEmergencyGrant } from "@/lib/supportGrantServer";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" } as const;
const fail = (status: number, error: string, code?: string) => NextResponse.json({ error, ...(code ? { code } : {}) }, { status, headers: NO_STORE });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission(PERMISSIONS.MANAGE_ADMINS);
  if (isNextResponse(auth)) return auth;
  const { id } = await params;
  if (unusableId(id)) return fail(404, "Không tìm thấy lớp");
  const course = await prisma.course.findUnique({ where: { id }, select: { id: true, ownerId: true } });
  if (!course) return fail(404, "Không tìm thấy lớp");
  if (course.ownerId === auth.userId) return fail(400, "Đây là lớp của bạn — mở ở khu dạy, không cần quyền hỗ trợ", "OWN_CLASS");

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "Thân yêu cầu phải là JSON");
  const reason = normalizeSupportReason(body.reason, "khan_cap");
  if (!reason.ok) return fail(400, reason.error, "REASON");

  const now = new Date();
  const open = await prisma.courseSupportGrant.findFirst({ where: { courseId: id, kind: "khan_cap", granteeId: auth.userId, revokedAt: null, expiresAt: { gt: now } }, select: { id: true } });
  if (open) return fail(409, "Bạn đang có quyền hỗ trợ khẩn còn hạn ở lớp này", "ALREADY_OPEN");

  const g = await openEmergencyGrant(course, auth.userId, reason.value, now);
  return NextResponse.json({ ok: true, id: g.id, expiresAt: g.expiresAt.toISOString() }, { headers: NO_STORE });
}

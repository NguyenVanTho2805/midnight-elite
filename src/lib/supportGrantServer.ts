// TACH-QUAN-DAY (30/11/2026) — phần CHẠM DB của quyền hỗ trợ có thời hạn (bảng CourseSupportGrant). Quy tắc thuần ở src/lib/courseAccess.ts.
//   Giáo viên (chủ lớp) mở cho đội quản trị: 48 giờ, mở lại = gia hạn (thu hồi dòng cũ, tạo dòng mới).
//   Quản trị cấp 1 mở khẩn cho chính mình: 24 giờ, bắt buộc lý do, báo ngay cho chủ lớp (thông báo không tên học sinh, không số tiền, không chép lý do).
//   Thu hồi: chủ lớp thu mọi dòng; quản trị trung tâm kết thúc được dòng đang áp cho mình (xong việc thì đóng sớm).
// Nhật ký (AuditLog): support_grant.open / support_grant.revoke — chỉ mã lớp, mã dòng, loại, số giờ; không chép lý do (lý do nằm ở bảng, chỉ người trong cuộc xem).
import { prisma } from "@/lib/prisma";
import { logAction } from "@/lib/auditLog";
import { notify } from "@/lib/notify";
import { classBase } from "@/lib/tutorClassRoutes";
import { SUPPORT_GRANT_HOURS, supportGrantCovers, supportGrantExpiry } from "@/lib/courseAccess";
import type { SupportGrantView } from "@/lib/supportGrantView";

export type { SupportGrantView } from "@/lib/supportGrantView";

/** Các dòng CÒN HIỆU LỰC của lớp, mới nhất trước. `viewerId` để đánh dấu dòng áp cho chính người xem. */
export async function listActiveGrants(courseId: string, viewerId: string, now: Date = new Date()): Promise<SupportGrantView[]> {
  const rows = await prisma.courseSupportGrant.findMany({
    where: { courseId, revokedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" }, take: 20,
    select: { id: true, kind: true, reason: true, expiresAt: true, createdAt: true, grantedById: true, granteeId: true },
  });
  const ids = [...new Set(rows.flatMap(r => [r.grantedById, r.granteeId]).filter((x): x is string => !!x))];
  const names = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map(u => [u.id, u.name]));
  return rows.map(r => ({
    id: r.id, kind: r.kind === "khan_cap" ? "khan_cap" : "giao_vien_mo", reason: r.reason, expiresAt: r.expiresAt.toISOString(), createdAt: r.createdAt.toISOString(),
    grantedBy: names.get(r.grantedById) ?? null, grantee: r.granteeId ? (names.get(r.granteeId) ?? null) : null, mine: r.granteeId === viewerId,
  }));
}

/** Chủ lớp mở (hoặc gia hạn) quyền hỗ trợ cho đội quản trị. */
export async function openTeacherGrant(courseId: string, ownerId: string, reason: string, now: Date = new Date()): Promise<{ id: string; expiresAt: Date }> {
  const expiresAt = supportGrantExpiry("giao_vien_mo", now);
  const g = await prisma.$transaction(async tx => {
    await tx.courseSupportGrant.updateMany({ where: { courseId, kind: "giao_vien_mo", revokedAt: null, expiresAt: { gt: now } }, data: { revokedAt: now, revokedById: ownerId } });
    return tx.courseSupportGrant.create({ data: { courseId, kind: "giao_vien_mo", grantedById: ownerId, granteeId: null, reason, expiresAt }, select: { id: true, expiresAt: true } });
  });
  await logAction(ownerId, "support_grant.open", "Course", courseId, { grantId: g.id, kind: "giao_vien_mo", hours: SUPPORT_GRANT_HOURS.giao_vien_mo });
  return g;
}

/** Quản trị cấp 1 mở khẩn cho chính mình. Báo chủ lớp (nếu có và khác người mở). */
export async function openEmergencyGrant(course: { id: string; ownerId: string | null }, adminId: string, reason: string, now: Date = new Date()): Promise<{ id: string; expiresAt: Date }> {
  const expiresAt = supportGrantExpiry("khan_cap", now);
  const g = await prisma.courseSupportGrant.create({
    data: { courseId: course.id, kind: "khan_cap", grantedById: adminId, granteeId: adminId, reason, expiresAt }, select: { id: true, expiresAt: true },
  });
  await logAction(adminId, "support_grant.open", "Course", course.id, { grantId: g.id, kind: "khan_cap", hours: SUPPORT_GRANT_HOURS.khan_cap });
  if (course.ownerId && course.ownerId !== adminId) {
    await notify(course.ownerId, {
      type: "support_grant_emergency",
      title: "Quản trị đã mở hỗ trợ khẩn vào lớp của bạn",
      message: `Quản trị cấp 1 có quyền như chủ lớp trong ${SUPPORT_GRANT_HOURS.khan_cap} giờ để xử lý sự cố. Xem lý do và thu hồi trong Cài đặt lớp.`,
      link: `${classBase(course.id)}?tab=cai-dat&muc=ho-tro`, // mở thẳng mục "Quản trị hỗ trợ" (xem lý do, thu hồi)
    });
  }
  return g;
}

export type RevokeResult = "ok" | "not_found" | "forbidden";

/** Thu hồi một dòng của lớp. Chủ lớp: mọi dòng. Quản trị trung tâm: dòng đang áp cho mình. Dòng đã hết hạn / đã thu ⇒ not_found. */
export async function revokeGrant(
  courseId: string, grantId: string, actor: { userId: string; adminRole?: string | null; isOwner: boolean }, now: Date = new Date(),
): Promise<RevokeResult> {
  const g = await prisma.courseSupportGrant.findFirst({ where: { id: grantId, courseId }, select: { id: true, kind: true, granteeId: true, expiresAt: true, revokedAt: true } });
  if (!g || g.revokedAt || g.expiresAt.getTime() <= now.getTime()) return "not_found";
  if (!actor.isOwner && !supportGrantCovers(g, actor.userId, actor.adminRole, now)) return "forbidden";
  const r = await prisma.courseSupportGrant.updateMany({ where: { id: g.id, revokedAt: null }, data: { revokedAt: now, revokedById: actor.userId } });
  if (r.count === 0) return "not_found";
  await logAction(actor.userId, "support_grant.revoke", "Course", courseId, { grantId: g.id, kind: g.kind, by: actor.isOwner ? "owner" : "admin" });
  return "ok";
}

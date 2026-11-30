// TACH-QUAN-DAY (30/11/2026) — quyền hỗ trợ có thời hạn của quản trị vào MỘT lớp (đặc tả docs/kin/phong-ban/dac-ta/TACH-QUAN-DAY.md).
//   GET    → { grants: SupportGrantView[], canOpen }      chủ lớp + quản trị trung tâm (đang hỗ trợ hoặc chỉ xem). Đồng giảng / bộ môn: 403.
//   POST   { reason? } → { ok, id, expiresAt }            CHỈ chủ lớp: mở cho đội quản trị 48 giờ; mở lại = gia hạn.
//   DELETE ?id=<grantId> → { ok }                         chủ lớp thu mọi dòng; quản trị trung tâm kết thúc dòng đang áp cho mình.
// Thứ tự lỗi: 401 → 403 khoá / không phải gia sư → 404 lớp → 403 người lạ → 403 vai không đủ → 400 dữ liệu.
import { NextRequest, NextResponse } from "next/server";
import { requireCourseAccess } from "@/lib/courseAccessServer";
import { normalizeSupportReason } from "@/lib/courseAccess";
import { listActiveGrants, openTeacherGrant, revokeGrant } from "@/lib/supportGrantServer";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" } as const;
const fail = (status: number, error: string, code?: string) => NextResponse.json({ error, ...(code ? { code } : {}) }, { status, headers: NO_STORE });

type Ctx = { params: Promise<{ courseId: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { courseId } = await params;
  const acc = await requireCourseAccess(courseId);
  if (!acc.ok) return acc.res;
  if (acc.role !== "owner" && acc.role !== "admin" && acc.role !== "quan_tri") return fail(403, "Chỉ chủ lớp hoặc quản trị xem được mục này", "ROLE_FORBIDDEN");
  const grants = await listActiveGrants(acc.course.id, acc.session.userId);
  return NextResponse.json({ grants, canOpen: acc.role === "owner" }, { headers: NO_STORE });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { courseId } = await params;
  const acc = await requireCourseAccess(courseId);
  if (!acc.ok) return acc.res;
  if (acc.role !== "owner") return fail(403, "Chỉ chủ lớp mới mở quyền hỗ trợ cho quản trị", "ROLE_FORBIDDEN");
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (body !== null && (typeof body !== "object" || Array.isArray(body))) return fail(400, "Thân yêu cầu phải là JSON");
  const reason = normalizeSupportReason(body?.reason, "giao_vien_mo");
  if (!reason.ok) return fail(400, reason.error);
  const g = await openTeacherGrant(acc.course.id, acc.session.userId, reason.value);
  return NextResponse.json({ ok: true, id: g.id, expiresAt: g.expiresAt.toISOString() }, { headers: NO_STORE });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { courseId } = await params;
  const acc = await requireCourseAccess(courseId);
  if (!acc.ok) return acc.res;
  if (acc.role !== "owner" && acc.role !== "admin" && acc.role !== "quan_tri") return fail(403, "Chỉ chủ lớp hoặc quản trị thu hồi được", "ROLE_FORBIDDEN");
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return fail(400, "Thiếu mã quyền hỗ trợ");
  const r = await revokeGrant(acc.course.id, id, { userId: acc.session.userId, adminRole: acc.session.adminRole, isOwner: acc.role === "owner" });
  if (r === "not_found") return fail(404, "Quyền hỗ trợ này không còn hiệu lực");
  if (r === "forbidden") return fail(403, "Bạn không thu hồi được quyền hỗ trợ này", "ROLE_FORBIDDEN");
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

// TACH-QUAN-DAY — hình dạng JSON của một dòng quyền hỗ trợ (GET /api/tutor/lop/[courseId]/ho-tro-quan-tri) và cách hiện giờ hết hạn.
// Thuần: không DB, không React — dùng chung cho máy chủ (supportGrantServer) và hai khối giao diện (HoTroQuanTri, HoTroKhanPanel).
import type { SupportGrantKind } from "@/lib/courseAccess";

export interface SupportGrantView {
  id: string; kind: SupportGrantKind; reason: string; expiresAt: string; createdAt: string;
  grantedBy: string | null; grantee: string | null; mine: boolean;
}

/** ISO → "dd/mm hh:mm" theo giờ Việt Nam (UTC+7, không giờ mùa hè). */
export function vnShortTime(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3_600_000).toISOString();
  return `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`;
}

/** Dòng nào đang áp cho người xem là quản trị: dòng khẩn của chính mình, hoặc dòng giáo viên mở cho cả đội. */
export const grantForViewer = (grants: SupportGrantView[]): SupportGrantView | null => grants.find(g => g.mine || g.kind === "giao_vien_mo") ?? null;

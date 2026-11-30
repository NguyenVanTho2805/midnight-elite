// Bảng lớp của gia sư: GET → { rows, totalStudents }. Gia sư: khoá theo chính gia sư đó.
// TACH-QUAN-DAY (30/11/2026): khu dạy của quản trị trung tâm chỉ còn lớp MÌNH dạy + lớp đang có quyền hỗ trợ + lớp của trung tâm không chủ (managedCourseIds, `scope: "own"`); xem mọi lớp ở trang quản trị /admin/khoa-hoc.
// Không qua requireTutor (invoiceServer.ts là tệp khoá tiền) cho nhánh quản trị.
import { NextResponse } from "next/server";
import { isNextResponse, requireSession } from "@/lib/auth-guard";
import { requireTutor } from "@/lib/invoiceServer";
import { loadTutorClassTable } from "@/lib/tutorClassTableServer";
import { managedCourseIds } from "@/lib/courseAccessServer";
import { isCenterAdmin } from "@/lib/tutorGate";

export async function GET() {
  const s = await requireSession();
  if (isNextResponse(s)) return s;
  if (isCenterAdmin(s)) return NextResponse.json({ ...(await loadTutorClassTable(s.userId, await managedCourseIds(s))), scope: "own" }, { headers: { "Cache-Control": "no-store" } });
  const auth = await requireTutor();
  if (isNextResponse(auth)) return auth;
  return NextResponse.json(await loadTutorClassTable(auth.userId), { headers: { "Cache-Control": "no-store" } });
}

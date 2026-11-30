// Truy vấn cho bảng "Lớp học" (xem tutorClassTable.ts). Chỉ ĐỌC; khoá theo chính gia sư (Chủ nhiệm: mọi lớp).
import { prisma } from "@/lib/prisma";
import { formatScheduleRules, type TutorClassRow } from "@/lib/tutorClassTable";
import { coverImageOf } from "@/lib/tutorClassRoutes";

/** `tutorId` null = Chủ nhiệm (quản trị trung tâm, SCL-B Q1): MỌI lớp, mỗi dòng kèm gia sư phụ trách. */
// TACH-QUAN-DAY: `extraIds` = lớp người này đang có quyền hỗ trợ (quản trị trung tâm) — hiện cùng lớp mình dạy. tutorId null = mọi lớp (chỉ còn dùng ở chỗ khác nếu có).
export async function loadTutorClassTable(tutorId: string | null, extraIds: string[] = []): Promise<{ rows: TutorClassRow[]; totalStudents: number }> {
  const own = tutorId ? (extraIds.length ? { OR: [{ ownerId: tutorId }, { id: { in: extraIds } }] } : { ownerId: tutorId }) : {};
  const [courses, byCourse, students, rules, taught] = await Promise.all([
    prisma.course.findMany({ where: own, select: { id: true, name: true, category: true, status: true, classStatus: true, capacity: true, bg: true, ownerId: true, owner: { select: { name: true } } }, orderBy: { createdAt: "desc" } }),
    prisma.enrollment.groupBy({ by: ["courseId"], where: { status: "active", course: own }, _count: { _all: true } }),
    prisma.enrollment.findMany({ where: { status: "active", course: own }, select: { userId: true }, distinct: ["userId"] }),
    prisma.classSchedule.findMany({ where: { active: true, course: own }, select: { courseId: true, dayOfWeek: true, startTime: true, endTime: true } }),
    prisma.attendanceSession.groupBy({ by: ["courseId"], where: { course: own }, _count: { _all: true } }),
  ]);
  const countOf = new Map(byCourse.map(r => [r.courseId, r._count._all]));
  const taughtOf = new Map(taught.map(r => [r.courseId, r._count._all]));
  return {
    totalStudents: students.length,
    rows: courses.map(c => ({
      id: c.id, name: c.name, category: c.category, classStatus: c.classStatus, hidden: !c.status,
      students: countOf.get(c.id) ?? 0, capacity: c.capacity,
      schedule: formatScheduleRules(rules.filter(r => r.courseId === c.id)),
      sessionsTaught: taughtOf.get(c.id) ?? 0,
      cover: coverImageOf(c.bg), // chỉ https đã lọc (coverImageOf); chuỗi bg thô không bao giờ rời máy chủ
      ...(tutorId ? {} : { owner: { id: c.ownerId, name: c.owner?.name ?? "" } }),
    })),
  };
}

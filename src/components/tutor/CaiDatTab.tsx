// GS-LOP-GON (09/11/2026) — tab "Cài đặt" của lớp gia sư (/lop-cua-toi/quan-lop/[id]?tab=cai-dat). Mục con (?muc=, không thêm tab thứ 7):
// Thông tin (mặc định: form sửa lớp, TabCaiDat) · Học phí · Đồng giảng · Cộng đồng · Bản ghi. Học phí lớp (LopHocPhi, LopPhiKhac) chỉ ĐỔI CHỖ từ tab "Học phí" của LopChiTiet —
// TIỀN: không sửa dòng nào trong hai tệp đó, không thêm nút tạo phiếu / thanh toán. "Đồng giảng" = GiaoVienLop (giáo viên cùng dạy). Cộng đồng và Bản ghi là lối đi tới trang riêng
// (/lop-cua-toi/kiem-duyet, /lop-cua-toi/<id>/ban-ghi) — giữ nguyên route.
"use client";
import Link from "next/link";
import { kinButtonClass } from "@/components/kin/Button";
import { KinSectionHead } from "@/components/kin/SectionHead";
import GiaoVienLop from "@/components/tutor/GiaoVienLop";
import LopHocPhi from "@/components/tutor/LopHocPhi";
import LopPhiKhac from "@/components/tutor/LopPhiKhac";
import MucNav from "@/components/tutor/quan-lop/MucNav";
import QuanLopCourse from "@/components/tutor/quan-lop/QuanLopCourse";
import { classBase, MUC_CAI_DAT, type MucCaiDat } from "@/lib/tutorClassRoutes";
import type { ClassSettingsData } from "@/lib/tutorClassPageServer";
import { featureOn } from "@/lib/features";
import HocOnlineMuc from "@/components/tutor/HocOnlineMuc"; // DG-HOC-ONLINE
import AdminManageNote from "@/components/tutor/quan-lop/AdminManageNote";
import HoTroQuanTri from "@/components/tutor/HoTroQuanTri"; // TACH-QUAN-DAY

const LABEL: Record<MucCaiDat, string> = { "thong-tin": "Thông tin", "hoc-phi": "Học phí", "dong-giang": "Đồng giảng", "cong-dong": "Cộng đồng", "ban-ghi": "Bản ghi", "hoc-online": "Học online", "ho-tro": "Quản trị hỗ trợ" };

function OpenPage({ title, href, note, action }: { title: string; href: string; note: string; action: string }) {
  return (
    <section className="max-w-xl">
      <KinSectionHead title={title} />
      <p className="pt-4 text-[length:var(--kin-co-goc)] leading-5 text-[var(--kin-chu-mo)]">{note}</p>
      <Link href={href} className={`${kinButtonClass("secondary")} mt-4`}>{action}</Link>
    </section>
  );
}

export default function CaiDatTab({ d }: { d: ClassSettingsData }) {
  const base = `${classBase(d.courseId)}?tab=cai-dat`;
  const mucHref = (m: MucCaiDat) => (m === "thong-tin" ? base : `${base}&muc=${m}`);
  // DG (14/11/2026): mục "Học phí" ẩn khi cờ HOC_PHI tắt (mặc định); mở thẳng ?muc=hoc-phi thì hiện mục đầu (Thông tin). Không đụng LopHocPhi / LopPhiKhac (TIỀN).
  // SCL-B: Chủ nhiệm không có mục Học phí / Học online (API chỉ của gia sư chủ lớp ⇒ 403); một dòng chỉ sang trang quản trị thay vào.
  const adminOnly: MucCaiDat[] = d.centerAdmin ? ["hoc-phi", "hoc-online"] : [];
  // SCL-D (P2-4): "Bản ghi" chuyển sang tab Video của lớp; ?muc=ban-ghi cũ vẫn hiện lối sang đó (không vào dải mục).
  const mucs = MUC_CAI_DAT.filter(m => (m !== "hoc-phi" || featureOn("HOC_PHI")) && !adminOnly.includes(m) && m !== "ban-ghi");
  const oldBanGhi = d.muc === "ban-ghi";
  const muc: MucCaiDat = mucs.includes(d.muc) ? d.muc : "thong-tin";
  return (
    <div data-cai-dat-tab className="min-w-0 max-w-5xl">
      <MucNav label="Mục của Cài đặt" items={mucs.map(m => ({ key: m, label: LABEL[m], href: mucHref(m), active: muc === m }))} />

      {muc === "thong-tin" && !oldBanGhi && <QuanLopCourse courseId={d.courseId} view="cai-dat" />}

      {muc === "hoc-phi" && (
        <div className="space-y-[var(--kin-cach-muc)]">
          <LopHocPhi courseId={d.courseId} feeMode={d.feeMode} />
          <LopPhiKhac courseId={d.courseId} />
          {/* HP-31: "Gói buổi trả trước" đã ẩn theo quyết định của chủ 25/10/2026 (học xong mới thu học phí). Mã (LopGoiBuoi, API /packages) và hai bảng giữ nguyên để có thể bật lại. */}
        </div>
      )}

      {muc === "dong-giang" && <GiaoVienLop courseId={d.courseId} viewRole="owner" />}

      {muc === "cong-dong" && (
        <div className="space-y-[var(--kin-cach-muc)]">
          {/* LOI-01 (rà soát): bảng tin chung ẩn thì hỏi đáp của lớp mở ở /cong-dong?scope=<mã lớp> (chỉ thành viên lớp và gia sư). */}
          {!featureOn("CONG_DONG") && (
            <OpenPage title="Hỏi đáp trong lớp" href={`/cong-dong?scope=${encodeURIComponent(d.courseId)}`} action="Mở hỏi đáp của lớp"
              note="Câu hỏi học sinh của lớp gửi cho cô. Chỉ thành viên lớp và gia sư thấy; câu chưa trả lời cũng hiện ở Hộp việc." />
          )}
          <OpenPage title="Kiểm duyệt cộng đồng lớp" href="/lop-cua-toi/kiem-duyet" action="Mở Kiểm duyệt"
            note="Xem báo cáo bài viết trong các lớp của cô, xoá bài vi phạm hoặc bỏ qua." />
        </div>
      )}

      {oldBanGhi && (
        <OpenPage title="Bản ghi đã chuyển sang tab Video" href={`${classBase(d.courseId)}/video`} action="Mở tab Video"
          note="Video bài giảng và bản ghi buổi học giờ ở chung tab Video của lớp." />
      )}

      {/* DG-HOC-ONLINE: link Google Meet chung của lớp + email nhắc học sinh trước giờ học. */}
      {d.centerAdmin && adminOnly.includes(d.muc) && <AdminManageNote courseId={d.courseId} what="Học phí và học online" />}

      {/* TACH-QUAN-DAY: chủ lớp bật / thu quyền hỗ trợ có thời hạn; quản trị đang hỗ trợ xem còn bao lâu và kết thúc sớm. */}
      {muc === "ho-tro" && <HoTroQuanTri courseId={d.courseId} />}

      {muc === "hoc-online" && d.online && (
        <HocOnlineMuc courseId={d.courseId} joinUrl={d.online.joinUrl} leadMinutes={d.online.leadMinutes} flash={d.online.flash} />
      )}
    </div>
  );
}

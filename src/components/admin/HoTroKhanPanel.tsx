"use client";
// TACH-QUAN-DAY (30/11/2026) — khối đầu trang lớp ở khu quản trị, chỉ hiện với quản trị trung tâm KHÔNG phải chủ lớp đó.
//   Chưa có quyền hỗ trợ: "Chế độ chỉ xem" — xem lớp, danh sách học sinh để quản lý; không học phí / SĐT, không soạn / điểm danh / chấm, lưu sửa sẽ bị từ chối.
//   Có quyền hỗ trợ còn hạn: hiện hạn + nút sang khu dạy để sửa giúp + "Kết thúc hỗ trợ".
//   Quản trị cấp 1: "Mở hỗ trợ khẩn" (lý do ≥ 20 ký tự, 24 giờ, chủ lớp được báo ngay).
import { useCallback, useEffect, useState } from "react";
import { KinButton, useKinConfirm } from "@/components/kin";
import { KinCallout } from "@/components/kin/Callout";
import { KIN_FIELD, KIN_LABEL } from "@/components/kin/PageLayout";
import { callApi, useNotify } from "@/components/tutor/shared";
import { SUPPORT_EMERGENCY_REASON_MIN, SUPPORT_GRANT_HOURS, SUPPORT_REASON_MAX } from "@/lib/courseAccess";
import { grantForViewer, vnShortTime as vnTime, type SupportGrantView } from "@/lib/supportGrantView";

type Grant = SupportGrantView;

export default function HoTroKhanPanel({ courseId, isSuper, tutorHref }: { courseId: string; isSuper: boolean; tutorHref: string }) {
  const notify = useNotify();
  const { ask, dialog } = useKinConfirm();
  const listUrl = `/api/tutor/lop/${encodeURIComponent(courseId)}/ho-tro-quan-tri`;
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    callApi<{ grants: Grant[] }>(listUrl, { cache: "no-store" }).then(r => {
      if (!alive) return;
      if (r.ok) { setGrants(r.data.grants); setFailed(false); } else setFailed(true);
    });
    return () => { alive = false; };
  }, [listUrl, tick]);

  const active = grantForViewer(grants ?? []);

  async function openEmergency() {
    const ok = await ask({
      title: `Mở hỗ trợ khẩn ${SUPPORT_GRANT_HOURS.khan_cap} giờ?`,
      message: "Bạn có quyền như chủ lớp (học phí, liên hệ phụ huynh, sửa bài, điểm danh). Chủ lớp nhận thông báo ngay và thu hồi được. Mọi thao tác ghi nhật ký.",
      confirmLabel: "Mở hỗ trợ khẩn", tone: "nguy-hiem",
    });
    if (!ok) return;
    setBusy(true);
    const r = await callApi(`/api/admin/khoa-hoc/${encodeURIComponent(courseId)}/ho-tro-khan`, { method: "POST", body: JSON.stringify({ reason }) });
    setBusy(false);
    if (r.ok) { notify.ok("Đã mở hỗ trợ khẩn. Chủ lớp đã được báo."); setOpening(false); setReason(""); void load(); } else notify.err(r.data.error ?? "Chưa mở được");
  }

  async function end(g: Grant) {
    const ok = await ask({ title: "Kết thúc hỗ trợ?", message: "Bạn trở về chế độ chỉ xem lớp này ngay.", confirmLabel: "Kết thúc" });
    if (!ok) return;
    setBusy(true);
    const r = await callApi(`${listUrl}?id=${encodeURIComponent(g.id)}`, { method: "DELETE" });
    setBusy(false);
    if (r.ok) { notify.ok("Đã kết thúc hỗ trợ."); void load(); } else notify.err(r.data.error ?? "Chưa kết thúc được");
  }

  if (failed) return null; // không chặn trang quản trị khi khối này lỗi
  if (!grants) return null;
  return (
    <div data-ho-tro-khan className="px-5 py-3 border-b border-gray-100">
      {dialog}
      {active ? (
        <KinCallout title={`Bạn đang có quyền hỗ trợ lớp này đến ${vnTime(active.expiresAt)}`}>
          <p className="break-words">{active.kind === "khan_cap" ? "Hỗ trợ khẩn" : "Giáo viên nhờ hỗ trợ"} · Lý do: {active.reason}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={tutorHref} className="inline-flex min-h-[44px] items-center rounded-lg px-4 text-sm font-semibold" style={{ background: "var(--kin-nhan-nen)", color: "var(--kin-chu-tren-nut-chinh)" }}>Vào lớp ở khu dạy để sửa giúp</a>
            {(active.mine || active.kind === "giao_vien_mo") && <KinButton variant="secondary" disabled={busy} onClick={() => void end(active)}>Kết thúc hỗ trợ</KinButton>}
          </div>
        </KinCallout>
      ) : (
        <KinCallout title="Chế độ chỉ xem">
          Lớp này của giáo viên khác. Bạn xem được lớp và danh sách học sinh để quản lý; không xem học phí, số điện thoại, và không sửa bài, điểm danh hay chấm bài (lưu sửa sẽ bị từ chối).
          Cần vào sửa giúp: nhờ giáo viên bật “Cho quản trị vào hỗ trợ” trong Cài đặt lớp{isSuper ? ", hoặc mở hỗ trợ khẩn khi không liên lạc được giáo viên." : "."}
          {isSuper && !opening && <div className="mt-3"><KinButton variant="secondary" onClick={() => setOpening(true)}>Mở hỗ trợ khẩn</KinButton></div>}
          {isSuper && opening && (
            <div className="mt-3 space-y-2">
              <label htmlFor="ho-tro-khan-ly-do" className={KIN_LABEL}>Lý do (chủ lớp sẽ đọc được, ít nhất {SUPPORT_EMERGENCY_REASON_MIN} ký tự)</label>
              <textarea id="ho-tro-khan-ly-do" rows={2} maxLength={SUPPORT_REASON_MAX} value={reason} onChange={e => setReason(e.target.value)} className={`${KIN_FIELD} py-2 leading-5`} />
              <div className="flex flex-wrap gap-2">
                <KinButton disabled={busy || reason.trim().length < SUPPORT_EMERGENCY_REASON_MIN} onClick={() => void openEmergency()}>Mở hỗ trợ khẩn {SUPPORT_GRANT_HOURS.khan_cap} giờ</KinButton>
                <KinButton variant="ghost" disabled={busy} onClick={() => { setOpening(false); setReason(""); }}>Huỷ</KinButton>
              </div>
            </div>
          )}
        </KinCallout>
      )}
    </div>
  );
}

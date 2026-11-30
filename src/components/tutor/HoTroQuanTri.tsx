"use client";
// TACH-QUAN-DAY (30/11/2026) — mục "Quản trị hỗ trợ" trong Cài đặt lớp.
//   Chủ lớp: bật quyền hỗ trợ 48 giờ cho đội quản trị (khi gặp trục trặc cần quản trị vào sửa giúp), xem ai đang có quyền, thu hồi bất kỳ lúc nào.
//   Quản trị đang hỗ trợ: xem quyền còn bao lâu, kết thúc sớm khi xong việc.
// Bình thường quản trị chỉ XEM lớp (không học phí, không SĐT học sinh / phụ huynh, không soạn / điểm danh / chấm). Mọi lần mở / thu hồi ghi nhật ký.
import { useCallback, useEffect, useState } from "react";
import { KinButton, useKinConfirm } from "@/components/kin";
import { KinCallout } from "@/components/kin/Callout";
import { KinSectionHead } from "@/components/kin/SectionHead";
import { KinStatus } from "@/components/kin/Status";
import { KIN_FIELD, KIN_LABEL } from "@/components/kin/PageLayout";
import { callApi, useNotify } from "@/components/tutor/shared";
import { SUPPORT_GRANT_HOURS, SUPPORT_REASON_MAX } from "@/lib/courseAccess";
import { vnShortTime as vnTime, type SupportGrantView } from "@/lib/supportGrantView";

type Grant = SupportGrantView;

export default function HoTroQuanTri({ courseId }: { courseId: string }) {
  const notify = useNotify();
  const { ask, dialog } = useKinConfirm();
  const url = `/api/tutor/lop/${encodeURIComponent(courseId)}/ho-tro-quan-tri`;
  const [data, setData] = useState<{ grants: Grant[]; canOpen: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    callApi<{ grants: Grant[]; canOpen: boolean }>(url, { cache: "no-store" }).then(r => {
      if (!alive) return;
      if (r.ok) { setData({ grants: r.data.grants, canOpen: r.data.canOpen }); setErr(null); } else setErr(r.data.error ?? "Chưa tải được");
    });
    return () => { alive = false; };
  }, [url, tick]);

  async function open() {
    const ok = await ask({
      title: `Cho quản trị vào hỗ trợ ${SUPPORT_GRANT_HOURS.giao_vien_mo} giờ?`,
      message: "Trong thời gian này quản trị trung tâm có quyền như chủ lớp: xem học phí, liên hệ phụ huynh, sửa bài, điểm danh. Bạn thu hồi được bất kỳ lúc nào.",
      confirmLabel: "Cho vào hỗ trợ",
    });
    if (!ok) return;
    setBusy(true);
    const r = await callApi(url, { method: "POST", body: JSON.stringify({ reason }) });
    setBusy(false);
    if (r.ok) { notify.ok("Đã mở quyền hỗ trợ cho quản trị."); setReason(""); void load(); } else notify.err(r.data.error ?? "Chưa mở được");
  }

  async function revoke(g: Grant) {
    const ok = await ask({ title: "Thu hồi quyền hỗ trợ?", message: "Quản trị sẽ trở về chỉ xem lớp ngay lập tức.", confirmLabel: "Thu hồi" });
    if (!ok) return;
    setBusy(true);
    const r = await callApi(`${url}?id=${encodeURIComponent(g.id)}`, { method: "DELETE" });
    setBusy(false);
    if (r.ok) { notify.ok("Đã thu hồi."); void load(); } else notify.err(r.data.error ?? "Chưa thu hồi được");
  }

  return (
    <section data-ho-tro-quan-tri className="max-w-3xl space-y-4">
      {dialog}
      <KinSectionHead title="Quản trị hỗ trợ" />
      <p className="text-[length:var(--kin-co-goc)] text-[var(--kin-chu-phu)]">
        Bình thường quản trị trung tâm chỉ xem lớp và danh sách học sinh để quản lý, không thấy học phí và số điện thoại, không sửa bài hay điểm danh.
        Khi gặp trục trặc cần quản trị vào sửa giúp, bật quyền hỗ trợ có thời hạn ở đây.
      </p>
      {err && <p role="alert" className="text-[var(--kin-tt-chu-loi)]">{err}</p>}
      {!data && !err && <p role="status" className="text-[var(--kin-chu-mo)]">Đang tải…</p>}
      {data && (
        <>
          {data.grants.length === 0
            ? <KinCallout title="Chưa có quyền hỗ trợ nào đang mở">Quản trị đang ở chế độ chỉ xem với lớp này.</KinCallout>
            : (
              <ul className="space-y-3" data-ho-tro-danh-sach>
                {data.grants.map(g => (
                  <li key={g.id} data-ho-tro-dong={g.kind} className="rounded-[var(--kin-bo-md)] border border-[var(--kin-vien-thuong)] p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <KinStatus tone={g.kind === "khan_cap" ? "qua-han" : "cho"}>{g.kind === "khan_cap" ? "Hỗ trợ khẩn" : "Giáo viên mở"}</KinStatus>
                      <span className="text-[length:var(--kin-co-goc)] text-[var(--kin-chu-chinh)]">
                        {g.kind === "khan_cap" ? `${g.grantee ?? "Quản trị cấp 1"} đang có quyền` : "Đội quản trị đang có quyền"} · hết hạn {vnTime(g.expiresAt)}
                      </span>
                    </div>
                    <p className="mt-2 text-[length:var(--kin-co-goc)] text-[var(--kin-chu-phu)] break-words">Lý do: {g.reason}</p>
                    {(data.canOpen || g.mine || g.kind === "giao_vien_mo") && (
                      <div className="mt-3">
                        <KinButton variant="secondary" disabled={busy} onClick={() => void revoke(g)}>{data.canOpen ? "Thu hồi" : "Kết thúc hỗ trợ"}</KinButton>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          {data.canOpen && (
            <div className="space-y-2" data-ho-tro-mo>
              <label htmlFor="ho-tro-ly-do" className={KIN_LABEL}>Nhờ quản trị việc gì? (không bắt buộc)</label>
              <textarea id="ho-tro-ly-do" rows={2} maxLength={SUPPORT_REASON_MAX} value={reason} onChange={e => setReason(e.target.value)} className={`${KIN_FIELD} py-2 leading-5`}
                placeholder="Ví dụ: bảng học phí tháng 11 tính sai, nhờ kiểm giúp" />
              <KinButton disabled={busy} onClick={() => void open()}>
                {data.grants.some(g => g.kind === "giao_vien_mo") ? `Gia hạn thêm ${SUPPORT_GRANT_HOURS.giao_vien_mo} giờ` : `Cho quản trị vào hỗ trợ ${SUPPORT_GRANT_HOURS.giao_vien_mo} giờ`}
              </KinButton>
            </div>
          )}
        </>
      )}
    </section>
  );
}

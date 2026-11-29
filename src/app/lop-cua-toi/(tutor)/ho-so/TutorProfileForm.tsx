"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldValidation } from "@/components/kin/useFieldValidation";
import { required, type FieldRule } from "@/lib/fieldRules";
import { KinButton } from "@/components/kin";
import { CARD_STYLE, FIELD_STYLE, callApi, useNotify } from "@/components/tutor/shared";
import { CITY_MAX, CREDENTIAL_MAX, DISTRICT_MAX, MODE_LABEL, TEACHING_MODES, priceText as fmtPrice, type TeachingMode, type TutorTeaching } from "@/lib/tutorArea";
import { featureOn } from "@/lib/features";
import { isValidCover, parseIntroVideoInput } from "@/lib/tutorSearchMedia"; // hàm thuần, không kéo Prisma vào gói trình duyệt
import { DropZone } from "@/components/DropZone";

const BIO_MAX = 2000, SUBJECTS_MAX = 10, SUBJECT_LEN = 50;
const COVER_FILE_MAX_BYTES = 10 * 1024 * 1024; // tệp ảnh bìa gốc tối đa 10 MB (trước khi thu nhỏ)
// Chính tả KHỚP form đăng ký gia sư (dang-ky/page.tsx: "Hóa học", "Kỹ năng mềm"). Gia sư đăng ký bằng "Hóa học" mà gợi ý ghi "Hoá học" thì hồ sơ hiện hai môn trùng nhau.
// ĐX-06: chỉ là GỢI Ý khi gõ Tỉnh/Thành (không bắt buộc chọn trong danh sách); tên khác vẫn nhận, "TP.HCM" / "Sài Gòn" được KiN thống nhất khi lưu.
const CITY_SUGGEST = ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Hải Phòng", "Cần Thơ", "Huế"];
const SUGGEST = ["Toán", "Vật lý", "Hóa học", "Sinh học", "Ngữ văn", "Tiếng Anh", "Lịch sử", "Địa lý", "Tin học", "GDCD", "Luyện thi HSA", "Kỹ năng mềm"];

// Thu nhỏ ảnh về 256×256 (cắt giữa) rồi mã hoá JPEG — API giới hạn ~120KB.
async function toAvatarDataUrl(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  return c.toDataURL("image/jpeg", 0.85);
}

// BU-06b: ảnh bìa hiện ở hồ sơ công khai theo khung 16:9 → cắt giữa về 960×540, giảm chất lượng JPEG tới khi vừa giới hạn máy chủ (≤ 250 000 ký tự data URL). Không vừa → null.
async function toCoverDataUrl(file: File): Promise<string | null> {
  const bmp = await createImageBitmap(file);
  const W = 960, H = 540;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  // BU-06b rà soát: PNG nền trong suốt mà đổi sang JPEG thì nền thành ĐEN → tô nền trắng trước (từ khoá màu, không phải mã hex).
  g.fillStyle = "white"; g.fillRect(0, 0, W, H);
  const s = Math.max(W / bmp.width, H / bmp.height);
  const dw = bmp.width * s, dh = bmp.height * s;
  g.drawImage(bmp, (W - dw) / 2, (H - dh) / 2, dw, dh);
  bmp.close(); // trả bộ nhớ của ảnh gốc ngay (ảnh hàng chục nghìn pixel mỗi chiều có thể tốn cả GB)
  for (const q of [0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25]) {
    const url = c.toDataURL("image/jpeg", q);
    if (isValidCover(url)) return url;
  }
  return null;
}

export default function TutorProfileForm({ initialBio, initialSubjects, initialCity, initialTeaching, initialCover = null, initialVideo = "" }: {
  initialBio: string; initialSubjects: string[];
  /** ĐX-06: Tỉnh/Thành (users.city) và mục khu vực / hình thức đã lưu (null = chưa khai). */
  initialCity: string; initialTeaching: TutorTeaching | null;
  /** BU-06b: ảnh bìa (data URL đã kiểm) và link video YouTube (dạng chuẩn) đã lưu. */
  initialCover?: string | null; initialVideo?: string;
}) {
  const notify = useNotify();
  const [cover, setCover] = useState<string | null>(initialCover);
  const [coverDirty, setCoverDirty] = useState(false); // chỉ gửi ảnh bìa lên máy chủ khi gia sư vừa đổi/gỡ (ảnh nặng ~vài trăm KB)
  const [coverBusy, setCoverBusy] = useState(false);
  const coverNow = useRef<string | null>(initialCover); // ảnh bìa MỚI NHẤT trên màn (đọc được sau khi await, không bị closure cũ)
  const [video, setVideo] = useState(initialVideo);
  const [videoErr, setVideoErr] = useState("");
  const coverRef = useRef<HTMLInputElement>(null);
  const [bio, setBio] = useState(initialBio);
  const [city, setCity] = useState(initialCity);
  const [district, setDistrict] = useState(initialTeaching?.district ?? "");
  const [mode, setMode] = useState<"" | TeachingMode>(initialTeaching?.mode ?? "");
  const [credential, setCredential] = useState(initialTeaching?.credential ?? "");
  const [price, setPrice] = useState(initialTeaching?.price !== undefined ? String(initialTeaching.price) : "");
  const [showPrice, setShowPrice] = useState(initialTeaching?.showPrice === true);
  const [subjects, setSubjects] = useState<string[]>(initialSubjects);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // HT-02: báo lỗi ngay dưới ô (thay vì chỉ hiện thông báo nổi), viền đỏ + aria-invalid, nhảy tới ô lỗi đầu tiên khi bấm Lưu. Câu báo không chứa nội dung cô đã gõ.
  const rootRef = useRef<HTMLDivElement>(null);
  const rules = useMemo<Record<string, readonly FieldRule[]>>(() => ({
    subjects: [required("Chọn ít nhất 1 môn dạy")], // giá trị = các môn nối bằng dấu phẩy
    price: showPrice ? [required("Bật hiện giá thì hãy nhập giá tham khảo mỗi buổi"), v => (Number(v) > 0 ? null : "Giá tham khảo phải lớn hơn 0")] : [],
  }), [showPrice]);
  const fv = useFieldValidation(rules);
  const subjectsBind = fv.bind("subjects", subjects.join(","));
  const priceBind = fv.bind("price", price);

  useEffect(() => {
    let alive = true;
    callApi<{ avatarBase64?: string | null }>("/api/users/me/avatar").then(r => { if (alive && r.ok) setAvatar(r.data.avatarBase64 ?? null); });
    return () => { alive = false; };
  }, []);

  function addSubject(raw: string) {
    const s = raw.trim();
    if (!s) return;
    if (s.length > SUBJECT_LEN) { notify.err(`Tên môn tối đa ${SUBJECT_LEN} ký tự`); return; }
    if (subjects.some(x => x.toLocaleLowerCase("vi") === s.toLocaleLowerCase("vi"))) { setDraft(""); return; }
    if (subjects.length >= SUBJECTS_MAX) { notify.err(`Tối đa ${SUBJECTS_MAX} môn`); return; }
    setSubjects([...subjects, s]); setDraft("");
  }

  async function save() {
    if (!fv.validateAll({ subjects: subjects.join(","), price })) { fv.focusFirst(rootRef.current); return; }
    // ĐX-06: Tỉnh/Thành + khu vực / hình thức / trường + bằng cấp / giá tham khảo đi cùng một lần lưu. Để trống hết thì GỠ cả mục (hồ sơ công khai
    // không còn hiện khu vực). Giá chỉ hiện khi gia sư bật công tắc; tắt công tắc thì giá không ra công khai dù vẫn nhớ trong ô.
    const priceNum = price ? Number(price) : null;
    const empty = !city.trim() && !district.trim() && !mode && !credential.trim() && !price && !showPrice;
    const teaching = empty ? null : { district: district.trim() || null, mode: mode || null, credential: credential.trim() || null, price: priceNum, showPrice };
    // BU-06b: kiểm link YouTube ngay ở trình duyệt (máy chủ kiểm lại); nhập sai thì dừng, không lưu nửa vời.
    const vid = parseIntroVideoInput(video);
    if (!vid.ok) { setVideoErr(vid.error); document.getElementById("video-url")?.focus(); return; }
    setVideoErr("");
    setSaving(true);
    const sentCover = cover; // ảnh bìa thực sự được gửi lần này (nếu có thay đổi)
    const r = await callApi<{ error?: string; introVideoUrl?: string | null }>("/api/users/me/tutor-profile", { method: "PUT", body: JSON.stringify({
      bio, subjects, city: city.trim() || null, teaching,
      introVideoUrl: video.trim() || null,
      ...(coverDirty ? { coverUrl: sentCover } : {}),
    }) });
    setSaving(false);
    if (r.ok) {
      // BU-06b rà soát: chỉ xoá cờ "đã đổi" khi ảnh bìa trên màn VẪN là ảnh vừa gửi — gia sư bấm "Gỡ ảnh bìa"/chọn ảnh khác trong lúc đang lưu thì giữ cờ để lần Lưu sau áp dụng.
      if (coverNow.current === sentCover) setCoverDirty(false);
      setVideo(r.data.introVideoUrl ?? ""); notify.ok("Đã lưu hồ sơ.");
    } else notify.err(r.data.error ?? "Không lưu được hồ sơ");
  }

  async function onCover(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) { notify.err("Hãy chọn một tệp ảnh"); return; }
    // BU-06b rà soát: chặn tệp quá nặng TRƯỚC khi giải mã (một PNG 20000×20000 chỉ ~400 KB nhưng giải mã tốn ~1,6 GB RAM, có thể sập tab trên điện thoại).
    if (f.size > COVER_FILE_MAX_BYTES) { notify.err("Tệp ảnh quá lớn (tối đa 10 MB). Hãy chọn ảnh nhỏ hơn."); if (coverRef.current) coverRef.current.value = ""; return; }
    setCoverBusy(true);
    try {
      const url = await toCoverDataUrl(f);
      if (!url) notify.err("Ảnh này nặng quá, hãy chọn ảnh khác (JPG/PNG/WebP, dưới 250 KB sau khi thu nhỏ)");
      else { coverNow.current = url; setCover(url); setCoverDirty(true); }
    } catch { notify.err("Không đọc được ảnh này"); }
    finally { setCoverBusy(false); if (coverRef.current) coverRef.current.value = ""; }
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) { notify.err("Hãy chọn một tệp ảnh"); return; }
    setAvatarBusy(true);
    try {
      const dataUrl = await toAvatarDataUrl(f);
      const r = await callApi<{ error?: string }>("/api/users/me/avatar", { method: "PUT", body: JSON.stringify({ avatarBase64: dataUrl }) });
      if (r.ok) { setAvatar(dataUrl); notify.ok("Đã cập nhật ảnh đại diện."); } else notify.err(r.data.error ?? "Không lưu được ảnh");
    } catch { notify.err("Không đọc được ảnh này"); }
    finally { setAvatarBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  return (
    <div ref={rootRef} className="space-y-5">
      {/* Kéo thả ảnh vào thẻ = bấm "Chọn ảnh": cùng đi qua onFile (kiểm là ảnh, thu nhỏ, lưu). */}
      <DropZone onFiles={fs => { if (fs[0]) void onFile(fs[0]); }} disabled={avatarBusy} className="rounded-xl">
      <section className="rounded-xl p-5 flex items-center gap-4" style={CARD_STYLE} aria-labelledby="h-avatar">
        {avatar
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={avatar} alt="Ảnh đại diện hiện tại" className="w-20 h-20 rounded-full object-cover" style={{ border: "1px solid var(--kin-vien-thuong)" }} />
          : <div className="w-20 h-20 rounded-full flex items-center justify-center text-xl" style={{ background: "var(--kin-nen-nhan)", color: "var(--kin-chu-phu)" }} aria-hidden>?</div>}
        <div>
          <h2 id="h-avatar" className="font-bold" style={{ color: "var(--kin-chu-chinh)" }}>Ảnh đại diện</h2>
          <p className="text-xs mb-2" style={{ color: "var(--kin-chu-phu)" }}>Ảnh vuông, hiện trên hồ sơ công khai của bạn. Bấm “Chọn ảnh” hoặc kéo thả ảnh vào đây.</p>
          <input ref={fileRef} id="avatar-file" type="file" accept="image/*" className="sr-only" onChange={e => onFile(e.target.files?.[0])} />
          <KinButton variant="secondary" loading={avatarBusy} onClick={() => fileRef.current?.click()}>Chọn ảnh</KinButton>
        </div>
      </section>
      </DropZone>

      {/* BU-06b: ảnh bìa + video giới thiệu trên hồ sơ công khai. Tự khai, KiN không kiểm nội dung → nhắc rõ KHÔNG đăng ảnh/video có học sinh (trẻ em). */}
      <section className="rounded-xl p-5 space-y-4" style={CARD_STYLE} aria-labelledby="h-bia">
        <div>
          <h2 id="h-bia" className="font-bold mb-1" style={{ color: "var(--kin-chu-chinh)" }}>Ảnh bìa và video giới thiệu</h2>
          <p className="text-xs" style={{ color: "var(--kin-chu-phu)" }}>Tuỳ chọn. Hiện ở đầu hồ sơ công khai của bạn. KiN không kiểm nội dung ảnh và video.</p>
          <p className="text-sm font-semibold mt-2" style={{ color: "var(--kin-chu-chinh)" }} data-testid="luu-y-hoc-sinh">Không đăng ảnh/video có học sinh.</p>
        </div>

        {/* Kéo thả ảnh vào khối Ảnh bìa = bấm "Chọn ảnh bìa": cùng đi qua onCover (kiểm loại, 10 MB, thu nhỏ 16:9). */}
        <DropZone onFiles={fs => { if (fs[0]) void onCover(fs[0]); }} disabled={coverBusy} className="rounded-lg">
          <p className="text-sm font-semibold mb-1" style={{ color: "var(--kin-chu-phu)" }}>Ảnh bìa</p>
          {cover
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={cover} alt="Ảnh bìa hiện tại" className="w-full aspect-video object-cover rounded-lg mb-2" style={{ border: "1px solid var(--kin-vien-thuong)" }} data-testid="anh-bia-xem-truoc" />
            : <div className="w-full aspect-[16/6] rounded-lg mb-2 flex items-center justify-center text-sm" style={{ background: "var(--kin-nen-bang)", color: "var(--kin-chu-mo)", border: "1px dashed var(--kin-vien-thuong)" }}>Chưa có ảnh bìa — hồ sơ dùng ảnh đại diện</div>}
          <input ref={coverRef} id="cover-file" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Chọn ảnh bìa" onChange={e => onCover(e.target.files?.[0])} />
          <div className="flex flex-wrap gap-2">
            <KinButton variant="secondary" loading={coverBusy} onClick={() => coverRef.current?.click()}>{cover ? "Đổi ảnh bìa" : "Chọn ảnh bìa"}</KinButton>
            {cover && <KinButton variant="secondary" onClick={() => { coverNow.current = null; setCover(null); setCoverDirty(true); }}>Gỡ ảnh bìa</KinButton>}
          </div>
          <p className="text-xs mt-1" style={{ color: "var(--kin-chu-mo)" }}>Kéo thả ảnh vào đây hoặc bấm chọn. JPG, PNG hoặc WebP; KiN tự thu nhỏ về khung 16:9, tối đa 250 KB. Bấm “Lưu hồ sơ” để áp dụng.</p>
        </DropZone>

        <div>
          <label htmlFor="video-url" className="block text-sm font-semibold mb-1" style={{ color: "var(--kin-chu-phu)" }}>Link video giới thiệu (YouTube)</label>
          <input id="video-url" value={video} maxLength={200} inputMode="url" autoComplete="off" placeholder="https://www.youtube.com/watch?v=…" className="w-full px-3 py-2 rounded-lg min-h-[44px]"
            style={{ ...FIELD_STYLE, ...(videoErr ? { border: "2px solid var(--kin-tt-chu-loi)" } : {}) }} aria-invalid={videoErr ? true : undefined} aria-describedby={videoErr ? "video-err" : undefined}
            onChange={e => { setVideo(e.target.value); if (videoErr) setVideoErr(""); }} />
          {videoErr && <p id="video-err" role="alert" className="text-sm mt-1" style={{ color: "var(--kin-tt-chu-loi)" }}>{videoErr}</p>}
          <p className="text-xs mt-1" style={{ color: "var(--kin-chu-mo)" }}>Chỉ nhận link YouTube (youtube.com hoặc youtu.be). Để trống để gỡ video.</p>
        </div>
      </section>

      <section className="rounded-xl p-5" style={CARD_STYLE} aria-labelledby="h-bio">
        <h2 id="h-bio" className="font-bold mb-1" style={{ color: "var(--kin-chu-chinh)" }}>Giới thiệu</h2>
        <p className="text-xs mb-2" style={{ color: "var(--kin-chu-phu)" }}>Kinh nghiệm dạy, thành tích, cách dạy. Phụ huynh đọc phần này khi chọn gia sư.</p>
        <label htmlFor="bio" className="sr-only">Giới thiệu</label>
        <textarea id="bio" value={bio} onChange={e => setBio(e.target.value)} maxLength={BIO_MAX} rows={7} className="w-full px-3 py-2 rounded-lg" style={FIELD_STYLE} />
        <p className="text-xs text-right mt-1" style={{ color: "var(--kin-chu-phu)" }}>{bio.length}/{BIO_MAX}</p>
      </section>

      <section className="rounded-xl p-5" style={CARD_STYLE} aria-labelledby="h-mon">
        <h2 id="h-mon" className="font-bold mb-1" style={{ color: "var(--kin-chu-chinh)" }}>Môn dạy</h2>
        <p className="text-xs mb-2" style={{ color: "var(--kin-chu-phu)" }}>Tối đa {SUBJECTS_MAX} môn. Gõ rồi nhấn Enter hoặc dấu phẩy để thêm.</p>
        <ul className="flex flex-wrap gap-2 mb-3" aria-label="Môn đã chọn">
          {subjects.map(s => (
            <li key={s} className="inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full text-sm" style={{ background: "var(--kin-nen-nhan)", color: "var(--kin-nhan-chu-tren-nhat)", border: "1px solid var(--kin-vien-thuong)" }}>
              {s}
              <button type="button" aria-label={`Bỏ môn ${s}`} onClick={() => setSubjects(subjects.filter(x => x !== s))} className="w-8 h-8 rounded-full">×</button>
            </li>
          ))}
          {subjects.length === 0 && <li className="text-sm" style={{ color: "var(--kin-chu-phu)" }}>Chưa chọn môn nào.</li>}
        </ul>
        <label htmlFor="subject-input" className="sr-only">Thêm môn dạy</label>
        <input id="subject-input" value={draft} maxLength={SUBJECT_LEN} placeholder="Ví dụ: Toán" className="w-full px-3 py-2 rounded-lg min-h-[44px]" style={{ ...FIELD_STYLE, ...(subjectsBind.error ? { border: "2px solid var(--kin-tt-chu-loi)" } : {}) }}
          aria-invalid={subjectsBind.error ? true : undefined} aria-describedby={subjectsBind.error ? "subject-err" : undefined}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addSubject(draft); } }}
          onBlur={() => { addSubject(draft); subjectsBind.onBlur(); }} />
        {subjectsBind.error && <p id="subject-err" className="text-sm mt-1" style={{ color: "var(--kin-tt-chu-loi)" }}>{subjectsBind.error}</p>}
        <div className="flex flex-wrap gap-2 mt-3" aria-label="Gợi ý môn">
          {SUGGEST.filter(s => !subjects.some(x => x.toLocaleLowerCase("vi") === s.toLocaleLowerCase("vi"))).map(s => (
            <button key={s} type="button" onClick={() => addSubject(s)} className="px-3 py-1.5 rounded-full text-sm min-h-[44px]" style={{ border: "1px dashed var(--kin-vien-thuong)", color: "var(--kin-chu-phu)" }}>+ {s}</button>
          ))}
        </div>
      </section>

      {/* ĐX-06 (Thọ chốt Q4): tuỳ chọn, không nhóm nào bắt buộc, KHÔNG nằm ở form đăng ký. Tự khai, KiN không xác minh.
          SCL F1 (P3): khu vực / giá chỉ phục vụ sàn Tìm gia sư — ẩn khi cờ TIM_GIA_SU tắt; giá trị đã lưu vẫn giữ nguyên khi bấm Lưu. */}
      {featureOn("TIM_GIA_SU") && <section className="rounded-xl p-5 space-y-4" style={CARD_STYLE} aria-labelledby="h-khu-vuc">
        <div>
          <h2 id="h-khu-vuc" className="font-bold mb-1" style={{ color: "var(--kin-chu-chinh)" }}>Khu vực và hình thức dạy</h2>
          <p className="text-xs" style={{ color: "var(--kin-chu-phu)" }}>
            Tuỳ chọn. Hiện công khai trên hồ sơ của bạn và giúp phụ huynh lọc theo nơi ở. KiN chỉ hiện quận/huyện, <b>không bao giờ hiện địa chỉ nhà</b> — đừng nhập số nhà hay tên đường ở đây.
          </p>
        </div>

        <div>
          <label htmlFor="khuvuc-city" className="block text-sm font-semibold mb-1" style={{ color: "var(--kin-chu-phu)" }}>Tỉnh/Thành</label>
          <input id="khuvuc-city" list="khuvuc-city-goi-y" value={city} maxLength={CITY_MAX} onChange={e => setCity(e.target.value)} placeholder="Ví dụ: Hà Nội" className="w-full px-3 py-2 rounded-lg min-h-[44px]" style={FIELD_STYLE} autoComplete="off" />
          <datalist id="khuvuc-city-goi-y">{CITY_SUGGEST.map(c => <option key={c} value={c} />)}</datalist>
        </div>

        <div>
          <label htmlFor="khuvuc-district" className="block text-sm font-semibold mb-1" style={{ color: "var(--kin-chu-phu)" }}>Quận/Huyện</label>
          <input id="khuvuc-district" value={district} maxLength={DISTRICT_MAX} onChange={e => setDistrict(e.target.value)} placeholder="Ví dụ: Cầu Giấy" className="w-full px-3 py-2 rounded-lg min-h-[44px]" style={FIELD_STYLE} autoComplete="off" />
        </div>

        <div role="radiogroup" aria-labelledby="khuvuc-mode-label">
          <p id="khuvuc-mode-label" className="text-sm font-semibold mb-1" style={{ color: "var(--kin-chu-phu)" }}>Hình thức dạy</p>
          <div className="flex rounded-lg overflow-hidden" style={{ border: "1px solid var(--kin-vien-o-nhap)" }}>
            {TEACHING_MODES.map(m => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(mode === m ? "" : m)}
                className="flex-1 px-2 py-2 text-sm font-semibold min-h-[44px]"
                style={{ background: mode === m ? "var(--kin-nhan-nen)" : "var(--kin-nen-trang)", color: mode === m ? "var(--kin-nhan-chu-tren-nen)" : "var(--kin-chu-chinh)" }}>
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          <p className="text-xs mt-1" style={{ color: "var(--kin-chu-mo)" }}>Bấm lại lựa chọn đang chọn để bỏ chọn.</p>
        </div>

        <div>
          <label htmlFor="khuvuc-credential" className="block text-sm font-semibold mb-1" style={{ color: "var(--kin-chu-phu)" }}>Trường và bằng cấp chính (tối đa {CREDENTIAL_MAX} ký tự)</label>
          <input id="khuvuc-credential" value={credential} maxLength={CREDENTIAL_MAX} onChange={e => setCredential(e.target.value)} placeholder="Ví dụ: ĐH Sư phạm Hà Nội · Cử nhân Toán" className="w-full px-3 py-2 rounded-lg min-h-[44px]" style={FIELD_STYLE} autoComplete="off" />
          <p className="text-xs mt-1" style={{ color: "var(--kin-chu-mo)" }}>Tự khai. KiN không xác minh và hồ sơ công khai ghi rõ “tự khai”.</p>
        </div>

        <div className="rounded-lg p-3" style={{ background: "var(--kin-nen-bang)" }}>
          <div className="flex items-center justify-between gap-3">
            <span id="khuvuc-price-label" className="font-semibold text-sm" style={{ color: "var(--kin-chu-chinh)" }}>Hiện giá tham khảo mỗi buổi</span>
            <button type="button" role="switch" aria-checked={showPrice} aria-labelledby="khuvuc-price-label" onClick={() => setShowPrice(!showPrice)}
              className="relative w-12 h-7 rounded-full flex-shrink-0" style={{ background: showPrice ? "var(--kin-nhan-nen)" : "var(--kin-vien-thuong)" }}>
              <span aria-hidden className="absolute top-1 w-5 h-5 rounded-full" style={{ left: showPrice ? "26px" : "4px", background: "var(--kin-nen-trang)" }} />
            </button>
          </div>
          <label htmlFor="khuvuc-price" className="block text-xs mt-2 mb-1" style={{ color: "var(--kin-chu-phu)" }}>Giá tham khảo mỗi buổi (đồng)</label>
          <input id="khuvuc-price" inputMode="numeric" value={price} maxLength={8} onChange={e => setPrice(e.target.value.replace(/\D/g, ""))} placeholder="Ví dụ: 150000" className="w-full px-3 py-2 rounded-lg min-h-[44px]" style={{ ...FIELD_STYLE, ...(priceBind.error ? { border: "2px solid var(--kin-tt-chu-loi)" } : {}) }} autoComplete="off"
            aria-invalid={priceBind.error ? true : undefined} aria-describedby={priceBind.error ? "khuvuc-price-err" : undefined} onBlur={priceBind.onBlur} />
          {priceBind.error && <p id="khuvuc-price-err" className="text-sm mt-1" style={{ color: "var(--kin-tt-chu-loi)" }}>{priceBind.error}</p>}
          {price && <p className="text-xs mt-1" style={{ color: "var(--kin-chu-mo)" }} data-testid="gia-xem-truoc">{fmtPrice(Number(price))}</p>}
          <p className="text-xs mt-1" style={{ color: "var(--kin-chu-phu)" }}>Tắt thì hồ sơ không hiện giá (phụ huynh hỏi qua Zalo). Đây chỉ là giá tham khảo: KiN không thu hộ và không dùng số này để tính tiền.</p>
        </div>
      </section>}

      {/* BU-06b rà soát: khoá Lưu khi ảnh bìa còn đang thu nhỏ — nếu không "Đã lưu hồ sơ." hiện ra mà ảnh mới chưa được gửi. */}
      <KinButton size="lg" onClick={save} loading={saving} disabled={coverBusy}>Lưu hồ sơ</KinButton>
    </div>
  );
}

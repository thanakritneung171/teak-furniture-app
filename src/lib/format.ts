export function hms(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function durationText(sec?: number | null): string {
  if (!sec) return '0 นาที';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h && m) return `${h} ชม. ${m} นาที`;
  if (h) return `${h} ชม.`;
  return `${m} นาที`;
}

export function thDate(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function thDateTime(iso?: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isOverdue(iso?: string | null): boolean {
  if (!iso) return false;
  // ครบกำหนด "วันนี้" ยังไม่ช้า — เทียบกับวันที่ตามเวลาไทย (ให้ตรงกับ overdueBefore ฝั่ง API)
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  return new Date(iso).getTime() < Date.parse(`${today}T00:00:00Z`);
}

/**
 * แปลงวันที่ที่ผู้ใช้พิมพ์ → 'YYYY-MM-DD' (ISO ที่ API รับ)
 * รับได้: วว/ดด/ปปปป, วว-ดด-ปปปป, วว.ดด.ปปปป (ปี พ.ศ. หรือ ค.ศ.) และ ปปปป-ด-ว
 * คืน undefined ถ้าว่าง, null ถ้าอ่านไม่ได้/ไม่ใช่วันที่จริง
 */
export function parseDateInput(raw: string): string | undefined | null {
  const s = raw.trim();
  if (!s) return undefined;
  let y: number;
  let m: number;
  let d: number;
  let r = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (r) {
    [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  } else {
    r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
    if (!r) return null;
    [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
    if (y < 100) y += y >= 43 ? 2500 : 2000; // 69 → 2569 (พ.ศ.), 26 → 2026
  }
  if (y > 2400) y -= 543; // พ.ศ. → ค.ศ.
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** "25,000 บาท" → 25000 ; ว่าง → undefined ; อ่านไม่ได้ → null */
export function parseMoney(raw: string): number | undefined | null {
  const s = raw.replace(/[,\s]|บาท|฿/g, '');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** ดึงข้อความ error จาก response ของ API (NestJS) ให้ผู้ใช้อ่านรู้เรื่อง */
export function apiErrorMessage(err: any, fallback = 'บันทึกไม่สำเร็จ ลองอีกครั้ง'): string {
  const res = err?.response;
  if (!res) return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง';
  if (res.status === 401) return 'หมดเวลาเข้าสู่ระบบ — ออกแล้วเข้าใหม่';
  if (res.status === 403) return 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้ (ต้องเป็นหัวหน้า/แอดมิน)';
  const msg = res.data?.message;
  const text = Array.isArray(msg) ? msg.join(', ') : msg;
  return text ? `${fallback} (${text})` : fallback;
}

// เครื่องมือซิงค์งานออฟไลน์: กดตอนไม่มีเน็ต → เก็บคิว → กลับมาออนไลน์ค่อยส่ง (idempotent)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { timerStart, timerStop, completeStage } from '../api/tasks';
import { uid } from '../lib/uid';
import { isOnline, onOnline } from './net';
import {
  ActionKind,
  FailedAction,
  QueuedAction,
  addFailed,
  enqueue,
  loadFailed,
  loadQueue,
  removeById,
  removeFailed,
} from './queue';

// lastSyncAt: bump ทุกครั้งที่มี action ซิงค์สำเร็จ — ให้ UI รู้ว่าควร refetch สถานะจริง
// pending/failed: เฉพาะของคนที่ login อยู่ · waitingFor: ชื่อคนอื่นที่มีงานค้างในเครื่องนี้
type SyncState = {
  pending: number;
  syncing: boolean;
  lastSyncAt: number;
  failed: FailedAction[];
  waitingFor: string[];
};
let state: SyncState = { pending: 0, syncing: false, lastSyncAt: 0, failed: [], waitingFor: [] };
const listeners = new Set<(s: SyncState) => void>();

function emit() {
  for (const l of listeners) l(state);
}
export function subscribeSync(cb: (s: SyncState) => void): () => void {
  listeners.add(cb);
  cb(state);
  return () => listeners.delete(cb);
}
export function getSyncState(): SyncState {
  return state;
}

async function currentUser(): Promise<{ id: string; name: string } | null> {
  try {
    const [token, raw] = [await AsyncStorage.getItem('token'), await AsyncStorage.getItem('user')];
    return token && raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
const isMine = (a: QueuedAction, userId?: string) => !!userId && (!a.userId || a.userId === userId);

async function refreshPending() {
  const me = await currentUser();
  const queue = await loadQueue();
  const failed = await loadFailed();
  state = {
    ...state,
    pending: queue.filter((a) => isMine(a, me?.id)).length,
    failed: failed.filter((a) => isMine(a, me?.id)),
    waitingFor: [
      ...new Set(queue.filter((a) => a.userId && a.userId !== me?.id).map((a) => a.userName ?? 'พนักงาน')),
    ],
  };
  emit();
}

// ส่ง action หนึ่งชิ้นไป API (พร้อม clientId + at)
// 'done' = สำเร็จ · 'retry' = เก็บไว้ในคิว ลองใหม่ทีหลัง · { rejected } = เซิร์ฟเวอร์ไม่รับ (มีเหตุผล)
async function sendOne(a: QueuedAction): Promise<'done' | 'retry' | { rejected: string }> {
  const opts = { clientId: a.id, at: a.at, stage: a.stage };
  try {
    if (a.kind === 'timer-start') await timerStart(a.taskId, opts);
    else if (a.kind === 'timer-stop') await timerStop(a.taskId, a.note, opts);
    else await completeStage(a.taskId, a.note, opts);
    return 'done';
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === undefined) return 'retry'; // network error
    if (status >= 500) return 'retry'; // เซิร์ฟเวอร์ล่ม
    // token หมดอายุ / timeout / ถูกจำกัดความถี่ — ไม่ใช่ความผิดของงาน ห้ามทิ้ง
    if (status === 401 || status === 408 || status === 429) return 'retry';
    // 4xx อื่น = conflict จริง (เช่น งานจบ stage ไปแล้ว) — เอาออกจากคิวกันตัน แต่ต้องแจ้งผู้ใช้
    const msg = err.response.data?.message;
    return { rejected: (Array.isArray(msg) ? msg.join(', ') : msg) || `รหัส ${status}` };
  }
}

// ระบายคิว FIFO — หยุดทันทีที่ส่งไม่ผ่านเพราะเน็ต (เก็บลำดับ start→stop→complete)
export async function flush(): Promise<void> {
  if (state.syncing) return;
  if (!isOnline()) return;
  state = { ...state, syncing: true };
  emit();
  let synced = 0;
  try {
    let items = await loadQueue();
    while (isOnline()) {
      // อ่านผู้ใช้ใหม่ทุกรอบ — อาจ logout/สลับคนระหว่างซิงค์
      const me = await currentUser();
      const head = items.find((a) => isMine(a, me?.id));
      if (!head) break;
      const res = await sendOne(head);
      if (res === 'retry') break; // ค่อยลองใหม่รอบหน้า
      // บันทึกรายการที่ไม่ผ่านก่อนลบออกจากคิว — ปิดแอปกลางคันก็ไม่หาย
      if (res !== 'done') await addFailed({ ...head, userId: head.userId ?? me?.id, reason: res.rejected });
      items = await removeById(head.id);
      synced++;
    }
  } finally {
    state = {
      ...state,
      syncing: false,
      lastSyncAt: synced > 0 ? Date.now() : state.lastSyncAt,
    };
    await refreshPending();
  }
}

// กด action หนึ่งครั้ง → เข้าคิวเสมอ (durable) แล้วพยายามส่งทันที
// คืน { synced } เพื่อให้ UI รู้ว่าควร refetch (true) หรือคงสถานะ optimistic ไว้ (false)
export async function performTaskAction(
  kind: ActionKind,
  taskId: string,
  extra: Pick<QueuedAction, 'note' | 'stage' | 'taskLabel'> = {},
): Promise<{ synced: boolean; clientId: string }> {
  const me = await currentUser();
  const action: QueuedAction = {
    id: uid(),
    kind,
    taskId,
    ...extra,
    at: new Date().toISOString(),
    createdAt: Date.now(),
    userId: me?.id,
    userName: me?.name,
  };
  await enqueue(action);
  await refreshPending();
  await flush();
  const stillQueued = (await loadQueue()).some((a) => a.id === action.id);
  return { synced: !stillQueued, clientId: action.id };
}

// เรียกหลัง login/logout — login แล้วส่งงานที่ค้างของคนนั้นต่อทันที
export async function onUserChanged(): Promise<void> {
  await refreshPending();
  await flush();
}

// ผู้ใช้รับทราบรายการที่ส่งไม่ผ่านแล้ว
export async function dismissFailed(): Promise<void> {
  await removeFailed(state.failed.map((a) => a.id));
  await refreshPending();
}

let started = false;
// เรียกครั้งเดียวตอนแอปเริ่ม — ตั้ง listener online + retry เป็นระยะ
export function initSync(): () => void {
  if (started) return () => {};
  started = true;
  refreshPending();
  const offOnline = onOnline(() => flush());
  const iv = setInterval(() => {
    if (state.pending > 0) flush();
  }, 20000);
  flush();
  return () => {
    offOnline();
    clearInterval(iv);
    started = false;
  };
}

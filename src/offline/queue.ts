// คิวงานที่กดตอนออฟไลน์ (เก็บถาวรใน AsyncStorage — เว็บใช้ localStorage, เนทีฟใช้ native store)
// FIFO: ซิงค์ตามลำดับที่กด เพื่อให้ start มาก่อน stop/complete เสมอ
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'offline_queue_v1';
const FAILED_KEY = 'offline_failed_v1';

export type ActionKind = 'timer-start' | 'timer-stop' | 'complete-stage';

export type QueuedAction = {
  id: string; // clientId — ใช้เป็น idempotency key ฝั่ง API
  kind: ActionKind;
  taskId: string;
  note?: string;
  stage?: string; // ขั้นที่ผู้ใช้เห็นตอนกด — เซิร์ฟเวอร์ใช้กันเลื่อนขั้นซ้ำ
  at: string; // ISO — เวลาจริงที่กดปุ่ม
  createdAt: number;
  // เจ้าของงาน — ส่งได้เฉพาะตอนคนนี้ login อยู่ กันงานไปลงชื่อคนอื่นเมื่อใช้เครื่องร่วมกัน
  // (รายการเก่าก่อนมีฟิลด์นี้ = undefined → ส่งในชื่อคนที่ login อยู่ เหมือนเดิม)
  userId?: string;
  userName?: string;
  taskLabel?: string; // ไว้บอกผู้ใช้ว่ารายการไหนส่งไม่ผ่าน
};

// รายการที่เซิร์ฟเวอร์ปฏิเสธ — เก็บไว้แจ้งผู้ใช้ ไม่ทิ้งเงียบ ๆ
export type FailedAction = QueuedAction & { reason: string };

// คิวใช้ read-modify-write → ต้องทำทีละอัน ไม่งั้นกดระหว่างซิงค์แล้วรายการใหม่ถูกเขียนทับหาย
let lock: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn, fn);
  lock = run.catch(() => {});
  return run;
}

export async function loadQueue(): Promise<QueuedAction[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as QueuedAction[]) : [];
  } catch {
    return [];
  }
}

async function saveQueue(items: QueuedAction[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(items));
}

export function enqueue(action: QueuedAction): Promise<QueuedAction[]> {
  return exclusive(async () => {
    const items = await loadQueue();
    items.push(action);
    await saveQueue(items);
    return items;
  });
}

export function removeById(id: string): Promise<QueuedAction[]> {
  return exclusive(async () => {
    const items = (await loadQueue()).filter((a) => a.id !== id);
    await saveQueue(items);
    return items;
  });
}

export async function loadFailed(): Promise<FailedAction[]> {
  try {
    const raw = await AsyncStorage.getItem(FAILED_KEY);
    return raw ? (JSON.parse(raw) as FailedAction[]) : [];
  } catch {
    return [];
  }
}

export function addFailed(item: FailedAction): Promise<void> {
  return exclusive(async () => {
    const items = (await loadFailed()).filter((a) => a.id !== item.id);
    await AsyncStorage.setItem(FAILED_KEY, JSON.stringify([...items, item]));
  });
}

export function removeFailed(ids: string[]): Promise<void> {
  return exclusive(async () => {
    const items = (await loadFailed()).filter((a) => !ids.includes(a.id));
    await AsyncStorage.setItem(FAILED_KEY, JSON.stringify(items));
  });
}

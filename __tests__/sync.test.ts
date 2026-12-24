const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => mockStore.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockStore.set(k, v),
    removeItem: async (k: string) => void mockStore.delete(k),
  },
}));
const mockApi = { timerStart: jest.fn(), timerStop: jest.fn(), completeStage: jest.fn() };
jest.mock('../src/api/tasks', () => ({
  timerStart: (...a: any[]) => mockApi.timerStart(...a),
  timerStop: (...a: any[]) => mockApi.timerStop(...a),
  completeStage: (...a: any[]) => mockApi.completeStage(...a),
}));

import { dismissFailed, flush, getSyncState, onUserChanged, performTaskAction } from '../src/offline/sync';
import { enqueue, loadQueue, removeById } from '../src/offline/queue';

const login = (id: string) => {
  mockStore.set('token', `t-${id}`);
  mockStore.set('user', JSON.stringify({ id, name: `ชื่อ${id}` }));
};
const logout = () => {
  mockStore.delete('token');
  mockStore.delete('user');
};
const http = (status: number, message?: string) => Object.assign(new Error(), { response: { status, data: { message } } });

beforeEach(async () => {
  mockStore.clear();
  Object.values(mockApi).forEach((f) => f.mockReset().mockResolvedValue({}));
  login('A');
  await onUserChanged();
});

test.each([401, 408, 429, 500])('HTTP %i ไม่ทิ้งงาน แล้วส่งต่อได้พร้อม clientId/เวลาเดิม', async (status) => {
  mockApi.timerStart.mockRejectedValueOnce(http(status));
  const r = await performTaskAction('timer-start', 'T1');
  expect(r.synced).toBe(false);
  expect(getSyncState().pending).toBe(1);
  await flush();
  expect(await loadQueue()).toHaveLength(0);
  expect(mockApi.timerStart.mock.calls[1]).toEqual(mockApi.timerStart.mock.calls[0]);
});

test('หมดเวลาแล้วคนอื่น login: ไม่ส่งในชื่อคนอื่น รอเจ้าของกลับมา', async () => {
  mockApi.timerStart.mockRejectedValueOnce(http(401));
  await performTaskAction('timer-start', 'T1');
  logout();
  await onUserChanged();
  expect(getSyncState().waitingFor).toEqual(['ชื่อA']);
  login('B');
  await onUserChanged();
  expect(mockApi.timerStart).toHaveBeenCalledTimes(1);
  expect(getSyncState().pending).toBe(0);
  await performTaskAction('timer-stop', 'T2'); // งานของ B ต้องไม่ติดคิวของ A
  expect(mockApi.timerStop).toHaveBeenCalledTimes(1);
  login('A');
  await onUserChanged();
  expect(mockApi.timerStart).toHaveBeenCalledTimes(2);
  expect(await loadQueue()).toHaveLength(0);
});

test('เซิร์ฟเวอร์ปฏิเสธ (400): แจ้งเหตุผล ไม่บล็อกรายการถัดไป', async () => {
  mockApi.timerStop.mockRejectedValueOnce(http(400, 'ไม่มี timer ที่กำลังทำงาน'));
  await performTaskAction('timer-stop', 'T1', { taskLabel: 'TASK-1' });
  await performTaskAction('complete-stage', 'T1');
  expect(mockApi.completeStage).toHaveBeenCalledTimes(1);
  expect(getSyncState().failed).toMatchObject([{ taskLabel: 'TASK-1', reason: 'ไม่มี timer ที่กำลังทำงาน' }]);
  await dismissFailed();
  expect(getSyncState().failed).toHaveLength(0);
});

test('กดเพิ่มระหว่างลบรายการเก่า: ไม่ถูกเขียนทับหาย', async () => {
  const mk = (id: string) => ({ id, kind: 'timer-start' as const, taskId: id, at: '', createdAt: 0 });
  await enqueue(mk('1'));
  await Promise.all([removeById('1'), enqueue(mk('2')), enqueue(mk('3'))]);
  expect((await loadQueue()).map((a) => a.id)).toEqual(['2', '3']);
});

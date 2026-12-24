import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius } from '../theme/tokens';
import { T } from './ui';
import { dismissFailed } from '../offline/sync';
import { useSyncState } from '../offline/useSync';
import { thDateTime } from '../lib/format';

const KIND = { 'timer-start': 'เริ่มงาน', 'timer-stop': 'หยุดงาน', 'complete-stage': 'เสร็จขั้นตอน' };

// แจ้งงานที่กดตอนออฟไลน์แล้วเซิร์ฟเวอร์ไม่รับ — ค้างไว้จนกว่าจะกดรับทราบ
export function SyncFailedBar() {
  const { failed } = useSyncState();
  if (!failed.length) return null;
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: colors.danger }}>
      <View style={styles.wrap}>
        <View style={{ flex: 1 }}>
          <T size={13} c={colors.white} w="semibold">
            บันทึกไม่สำเร็จ {failed.length} รายการ — แจ้งหัวหน้าหรือกดใหม่
          </T>
          {failed.slice(0, 3).map((f) => (
            <T key={f.id} size={12} c={colors.white}>
              {KIND[f.kind]} {f.taskLabel ?? ''} ({thDateTime(f.at)}): {f.reason}
            </T>
          ))}
          {failed.length > 3 ? (
            <T size={12} c={colors.white}>
              และอีก {failed.length - 3} รายการ
            </T>
          ) : null}
        </View>
        <Pressable onPress={() => dismissFailed()} style={styles.btn}>
          <T size={12} w="semibold" c={colors.danger}>
            รับทราบ
          </T>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  btn: { backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
});

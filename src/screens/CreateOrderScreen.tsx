import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { colors } from '../theme/tokens';
import { PrimaryButton, T } from '../components/ui';
import { Field } from '../components/Field';
import { createOrder } from '../api/orders';
import { apiErrorMessage, parseDateInput, parseMoney } from '../lib/format';
import { Nav } from '../navigation/types';

export default function CreateOrderScreen() {
  const nav = useNavigation<Nav>();
  const qc = useQueryClient();
  const [f, setF] = useState({
    customerName: '',
    customerPhone: '',
    dueDate: '',
    totalPrice: '',
    shippingAddress: '',
    note: '',
  });
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));

  // แปลงค่าที่พิมพ์ก่อนส่ง — รับวันที่แบบ วว/ดด/ปปปป (พ.ศ./ค.ศ.) และราคาที่มีจุลภาค
  const dueDate = parseDateInput(f.dueDate);
  const totalPrice = parseMoney(f.totalPrice);
  const dueDateError = dueDate === null ? 'รูปแบบวันที่ไม่ถูกต้อง เช่น 20/12/2569' : null;
  const priceError = totalPrice === null ? 'ใส่เป็นตัวเลข เช่น 25000' : null;

  const m = useMutation({
    networkMode: 'always', // ออฟไลน์ให้ error ทันที ไม่งั้น react-query จะพักไว้แล้วปุ่มหมุนค้าง
    mutationFn: () =>
      createOrder({
        customerName: f.customerName.trim(),
        customerPhone: f.customerPhone.trim() || undefined,
        dueDate: dueDate || undefined,
        totalPrice: totalPrice ?? undefined,
        shippingAddress: f.shippingAddress.trim() || undefined,
        note: f.note.trim() || undefined,
      }),
    onSuccess: (order: any) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      nav.replace('OrderDetail', { id: order.id });
    },
  });

  const valid = f.customerName.trim().length > 0 && !dueDateError && !priceError;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }} edges={['bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
          <Field label="ชื่อลูกค้า *" value={f.customerName} onChangeText={set('customerName')} placeholder="คุณสมชาย" />
          <Field label="เบอร์โทร" value={f.customerPhone} onChangeText={set('customerPhone')} keyboardType="phone-pad" />
          <Field
            label="กำหนดส่ง (วว/ดด/ปปปป)"
            value={f.dueDate}
            onChangeText={set('dueDate')}
            placeholder="20/12/2569"
            error={dueDateError}
          />
          <Field
            label="ราคาทั้ง Order (บาท)"
            value={f.totalPrice}
            onChangeText={set('totalPrice')}
            keyboardType="numeric"
            error={priceError}
          />
          <Field label="ที่อยู่จัดส่ง" value={f.shippingAddress} onChangeText={set('shippingAddress')} multiline />
          <Field label="หมายเหตุ" value={f.note} onChangeText={set('note')} multiline />
          {m.isError ? (
            <T c={colors.danger} size={13} style={{ marginBottom: 12 }}>
              {apiErrorMessage(m.error)}
            </T>
          ) : null}
          <PrimaryButton label="สร้างออเดอร์" onPress={() => m.mutate()} loading={m.isPending} disabled={!valid} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

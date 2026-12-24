import React, { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { colors, radius } from '../theme/tokens';
import { PrimaryButton, T } from '../components/ui';
import { Choice, Field } from '../components/Field';
import { pickImage } from '../lib/pickImage';
import { addProduct } from '../api/orders';
import { attachImage, uploadImage } from '../api/uploads';
import { imageUri } from '../api/client';
import { apiErrorMessage } from '../lib/format';
import { Nav, RootStackParamList } from '../navigation/types';

const REGIONS = ['เหนือ', 'กลาง', 'อีสาน', 'ใต้'].map((v) => ({ value: v, label: v }));
const COLORS = ['Natural', 'Walnut', 'Dark Brown', 'Black'].map((v) => ({ value: v, label: v }));
const FRAME = [
  { value: 'IN_HOUSE', label: 'ผลิตเอง' },
  { value: 'OUTSOURCED', label: 'รับโครง' },
];
const PRIORITY = [
  { value: 'NORMAL', label: 'ปกติ' },
  { value: 'URGENT', label: 'ด่วน' },
];

export default function AddProductScreen() {
  const nav = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'AddProduct'>>();
  const { orderId } = route.params;
  const qc = useQueryClient();

  const [name, setName] = useState('');
  const [productType, setProductType] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [details, setDetails] = useState('');
  const [region, setRegion] = useState('');
  const [color, setColor] = useState('');
  const [frameSource, setFrameSource] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  // สินค้าที่สร้างสำเร็จแล้วแต่แนบรูปไม่ครบ → กดซ้ำให้แนบต่อ ไม่สร้างสินค้าซ้ำ
  const created = useRef<{ productId: string; attached: number } | null>(null);

  const pick = async () => {
    const a = await pickImage();
    if (!a) return;
    setUploading(true);
    setUploadError('');
    try {
      const up = await uploadImage(a);
      setImages((x) => [...x, up.url]);
    } catch (e) {
      setUploadError(apiErrorMessage(e, 'อัปโหลดรูปไม่สำเร็จ ลองอีกครั้ง'));
    } finally {
      setUploading(false);
    }
  };

  const m = useMutation({
    networkMode: 'always', // ออฟไลน์ให้ error ทันที ไม่งั้น react-query จะพักไว้แล้วปุ่มหมุนค้าง
    mutationFn: async () => {
      if (!created.current) {
        const r = await addProduct(orderId, {
          name: name.trim(),
          productType: productType || undefined,
          quantity: quantity.trim() ? Number(quantity) : 1,
          details: details || undefined,
          region: region || undefined,
          color: color || undefined,
          frameSource: frameSource || undefined,
          priority,
        });
        created.current = { productId: r.product.id, attached: 0 };
      }
      const c = created.current;
      for (let i = c.attached; i < images.length; i += 1) {
        await attachImage({ ownerType: 'PRODUCT', ownerId: c.productId, url: images[i], isPrimary: i === 0 });
        c.attached = i + 1;
      }
    },
    onSuccess: () => {
      nav.goBack();
    },
    // รวมกรณีสร้างแล้วแต่แนบรูปพลาด — สินค้า/งานมีอยู่จริงแล้ว
    onSettled: () => {
      ['order', 'orders', 'board', 'tasks', 'my-work', 'overview', 'notifications'].forEach((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      );
    },
  });

  const quantityError =
    quantity.trim() && !/^[1-9]\d*$/.test(quantity.trim()) ? 'ใส่เป็นจำนวนเต็มตั้งแต่ 1 เช่น 2' : null;
  const valid = name.trim().length > 0 && !quantityError;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }} edges={['bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
          <T size={13} c={colors.textMuted} style={{ marginBottom: 16 }}>
            เพิ่มสินค้าเข้า {route.params.orderNumber ?? 'Order'} — ระบบจะสร้างงานผลิต (Task) ให้อัตโนมัติที่ขั้น “ขึ้นแบบ”
          </T>
          <Field label="ชื่อสินค้า *" value={name} onChangeText={setName} placeholder="เก้าอี้ไม้สักมีแขน" />
          <Field label="ประเภทสินค้า" value={productType} onChangeText={setProductType} placeholder="เก้าอี้ / โต๊ะ / ตู้" />
          <Field label="จำนวน" value={quantity} onChangeText={setQuantity} keyboardType="numeric" error={quantityError} />
          <Choice label="ภาค" options={REGIONS} value={region} onChange={setRegion} />
          <Choice label="สี" options={COLORS} value={color} onChange={setColor} />
          <Choice label="แหล่งโครง" options={FRAME} value={frameSource} onChange={setFrameSource} />
          <Choice label="ความสำคัญ" options={PRIORITY} value={priority} onChange={setPriority} />
          <Field label="รายละเอียด" value={details} onChangeText={setDetails} multiline />

          <T size={12} c={colors.forest700} w="semibold" style={{ marginBottom: 8 }}>
            รูปสินค้า
          </T>
          <View style={styles.imgRow}>
            {images.map((u) => (
              <Image key={u} source={{ uri: imageUri(u) }} style={styles.thumb} />
            ))}
            <Pressable onPress={pick} style={styles.addImg} disabled={uploading}>
              <T size={22} c={colors.forest700}>
                {uploading ? '…' : '+'}
              </T>
            </Pressable>
          </View>

          {uploadError ? (
            <T c={colors.danger} size={13} style={{ marginBottom: 12 }}>
              {uploadError}
            </T>
          ) : null}
          {m.isError ? (
            <T c={colors.danger} size={13} style={{ marginBottom: 12 }}>
              {created.current
                ? 'สร้างสินค้าแล้ว แต่แนบรูปไม่สำเร็จ — กดอีกครั้งเพื่อแนบรูปต่อ'
                : apiErrorMessage(m.error)}
            </T>
          ) : null}
          <PrimaryButton label="เพิ่มสินค้า + สร้างงาน" onPress={() => m.mutate()} loading={m.isPending} disabled={!valid || uploading} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  imgRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.sand200 },
  addImg: {
    width: 72,
    height: 72,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

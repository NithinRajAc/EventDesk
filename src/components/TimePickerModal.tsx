import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { usePalette } from '@/theme/palette';
import {
  formatMinutesToTime,
  getCurrentRoundedMinutes,
  joinMinutes12h,
  splitMinutes12h,
} from '@/utils/timeSlot';

interface TimePickerModalProps {
  visible: boolean;
  initialMinutes: number;
  onCancel: () => void;
  onConfirm: (minutes: number, formattedTime: string) => void;
}

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 60 }, (_, idx) => idx);
const QUICK_MINUTES = [0, 15, 30, 45];

export function TimePickerModal({
  visible,
  initialMinutes,
  onCancel,
  onConfirm,
}: TimePickerModalProps) {
  const palette = usePalette();
  const [hour12, setHour12] = useState(10);
  const [minute, setMinute] = useState(0);
  const [period, setPeriod] = useState<'AM' | 'PM'>('AM');

  useEffect(() => {
    if (visible) {
      const split = splitMinutes12h(initialMinutes);
      setHour12(split.hour12);
      setMinute(split.minute);
      setPeriod(split.period);
    }
  }, [visible, initialMinutes]);

  const totalMinutes = joinMinutes12h(hour12, minute, period);
  const formattedPreview = formatMinutesToTime(totalMinutes);

  const setNow = () => {
    const split = splitMinutes12h(getCurrentRoundedMinutes(1));
    setHour12(split.hour12);
    setMinute(split.minute);
    setPeriod(split.period);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: palette.text }]}>Select Time Slot</Text>
            <Pressable
              onPress={setNow}
              style={[styles.nowBtn, { backgroundColor: palette.primarySoft }]}
            >
              <Ionicons name="time-outline" size={14} color={palette.primary} />
              <Text style={[styles.nowBtnText, { color: palette.primary }]}>Now</Text>
            </Pressable>
          </View>

          <View
            style={[
              styles.previewBox,
              { backgroundColor: palette.cardElevated, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.previewText, { color: palette.text }]}>{formattedPreview}</Text>
          </View>

          <View style={styles.quickMinutesRow}>
            {QUICK_MINUTES.map((qm) => {
              const active = minute === qm;
              return (
                <Pressable
                  key={qm}
                  onPress={() => setMinute(qm)}
                  style={[
                    styles.quickMinuteChip,
                    {
                      backgroundColor: active ? palette.primary : palette.cardElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.quickMinuteText,
                      { color: active ? palette.primaryText : palette.textSecondary },
                    ]}
                  >
                    :{qm < 10 ? `0${qm}` : qm}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.columnsRow}>
            {/* Hour Column */}
            <View style={styles.columnWrap}>
              <Text style={[styles.colHeader, { color: palette.textMuted }]}>Hour</Text>
              <ScrollView
                style={[styles.scrollCol, { borderColor: palette.border }]}
                showsVerticalScrollIndicator={false}
              >
                {HOURS.map((h) => {
                  const active = h === hour12;
                  return (
                    <Pressable
                      key={h}
                      onPress={() => setHour12(h)}
                      style={[
                        styles.cell,
                        active && { backgroundColor: palette.primarySoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.cellText,
                          { color: active ? palette.primary : palette.text },
                          active && styles.cellTextActive,
                        ]}
                      >
                        {h}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Minute Column */}
            <View style={styles.columnWrap}>
              <Text style={[styles.colHeader, { color: palette.textMuted }]}>Min</Text>
              <ScrollView
                style={[styles.scrollCol, { borderColor: palette.border }]}
                showsVerticalScrollIndicator={false}
              >
                {MINUTES.map((m) => {
                  const active = m === minute;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setMinute(m)}
                      style={[
                        styles.cell,
                        active && { backgroundColor: palette.primarySoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.cellText,
                          { color: active ? palette.primary : palette.text },
                          active && styles.cellTextActive,
                        ]}
                      >
                        {m < 10 ? `0${m}` : m}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* AM/PM Column */}
            <View style={styles.periodWrap}>
              <Text style={[styles.colHeader, { color: palette.textMuted }]}>AM / PM</Text>
              <View style={styles.periodCol}>
                {(['AM', 'PM'] as const).map((p) => {
                  const active = p === period;
                  return (
                    <Pressable
                      key={p}
                      onPress={() => setPeriod(p)}
                      style={[
                        styles.periodBtn,
                        {
                          backgroundColor: active ? palette.primary : palette.cardElevated,
                          borderColor: active ? palette.primary : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.periodText,
                          { color: active ? palette.primaryText : palette.text },
                        ]}
                      >
                        {p}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={styles.footerRow}>
            <Pressable
              onPress={onCancel}
              style={[
                styles.footerBtn,
                { backgroundColor: palette.cardElevated, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.footerBtnText, { color: palette.textSecondary }]}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={() => onConfirm(totalMinutes, formattedPreview)}
              style={[
                styles.footerBtn,
                { backgroundColor: palette.primary, borderColor: palette.primary },
              ]}
            >
              <Text style={[styles.footerBtnText, { color: palette.primaryText }]}>Set Time</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  nowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  nowBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  previewBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  previewText: {
    fontSize: 28,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  quickMinutesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickMinuteChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
  },
  quickMinuteText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  columnsRow: {
    flexDirection: 'row',
    gap: 10,
    height: 190,
  },
  columnWrap: {
    flex: 1,
    gap: 6,
  },
  periodWrap: {
    width: 84,
    gap: 6,
  },
  colHeader: {
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  scrollCol: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
  },
  cell: {
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
    marginHorizontal: 4,
    marginVertical: 2,
  },
  cellText: {
    fontSize: 16,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  cellTextActive: {
    fontWeight: '800',
  },
  periodCol: {
    flex: 1,
    gap: 8,
  },
  periodBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodText: {
    fontSize: 16,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  footerBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});

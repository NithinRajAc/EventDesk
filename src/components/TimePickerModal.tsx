import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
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
  canClear?: boolean;
  onCancel: () => void;
  onClear?: () => void;
  onConfirm: (minutes: number, formattedTime: string) => void;
}

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 60 }, (_, idx) => idx);
const QUICK_MINUTES = [0, 15, 30, 45];
const CELL_HEIGHT = 40;
const CELL_MARGIN_V = 2;
const ROW_STEP = CELL_HEIGHT + CELL_MARGIN_V * 2;
const SCROLL_CONTENT_PADDING_V = 4;

export function TimePickerModal({
  visible,
  initialMinutes,
  canClear = false,
  onCancel,
  onClear,
  onConfirm,
}: TimePickerModalProps) {
  const palette = usePalette();
  const isDark = useColorScheme() === 'dark';
  const trayBg = isDark ? '#0B1324' : '#F1F5F9';
  const activeChipBg = isDark ? palette.cardElevated : '#FFFFFF';
  const [hour12, setHour12] = useState(10);
  const [minute, setMinute] = useState(0);
  const [period, setPeriod] = useState<'AM' | 'PM'>('AM');

  const hourScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const minuteScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const hourColHeightRef = useRef(168);
  const minuteColHeightRef = useRef(168);
  const needsInitialScrollRef = useRef(false);

  const scrollToTime = useCallback((targetHour12: number, targetMinute: number, animated: boolean) => {
    const hourIndex = HOURS.indexOf(targetHour12);
    if (hourIndex >= 0) {
      const hourY = Math.max(
        0,
        SCROLL_CONTENT_PADDING_V +
          hourIndex * ROW_STEP -
          (hourColHeightRef.current - ROW_STEP) / 2
      );
      hourScrollRef.current?.scrollTo({ y: hourY, animated });
    }

    const minuteIndex = MINUTES.indexOf(targetMinute);
    if (minuteIndex >= 0) {
      const minuteY = Math.max(
        0,
        SCROLL_CONTENT_PADDING_V +
          minuteIndex * ROW_STEP -
          (minuteColHeightRef.current - ROW_STEP) / 2
      );
      minuteScrollRef.current?.scrollTo({ y: minuteY, animated });
    }
  }, []);

  useEffect(() => {
    if (visible) {
      const split = splitMinutes12h(initialMinutes);
      setHour12(split.hour12);
      setMinute(split.minute);
      setPeriod(split.period);
      needsInitialScrollRef.current = true;

      const timer = setTimeout(() => {
        scrollToTime(split.hour12, split.minute, false);
        needsInitialScrollRef.current = false;
      }, 60);
      return () => clearTimeout(timer);
    }
    needsInitialScrollRef.current = false;
  }, [visible, initialMinutes, scrollToTime]);

  const totalMinutes = joinMinutes12h(hour12, minute, period);
  const formattedPreview = formatMinutesToTime(totalMinutes);

  const selectQuickMinute = (qm: number) => {
    setMinute(qm);
    scrollToTime(hour12, qm, true);
  };

  const setNow = () => {
    const split = splitMinutes12h(getCurrentRoundedMinutes(1));
    setHour12(split.hour12);
    setMinute(split.minute);
    setPeriod(split.period);
    scrollToTime(split.hour12, split.minute, true);
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.card,
              borderColor: isDark ? palette.border : 'rgba(15, 23, 42, 0.08)',
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View>
              <Text style={[styles.title, { color: palette.text }]}>Select Time</Text>
              <Text style={[styles.subtitle, { color: palette.textMuted }]}>
                Choose hour, minute and period
              </Text>
            </View>
            <View style={styles.headerActions}>
              {canClear && onClear ? (
                <Pressable
                  onPress={onClear}
                  style={[styles.nowBtn, { backgroundColor: palette.dangerSoft }]}
                >
                  <Ionicons name="close-circle-outline" size={14} color={palette.danger} />
                  <Text style={[styles.nowBtnText, { color: palette.danger }]}>Clear</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={setNow}
                style={[styles.nowBtn, { backgroundColor: palette.primarySoft }]}
              >
                <Ionicons name="time-outline" size={14} color={palette.primary} />
                <Text style={[styles.nowBtnText, { color: palette.primary }]}>Now</Text>
              </Pressable>
            </View>
          </View>

          <View
            style={[
              styles.previewBox,
              {
                backgroundColor: trayBg,
              },
            ]}
          >
            <Text style={[styles.previewText, { color: palette.text }]}>{formattedPreview}</Text>
          </View>

          <View style={[styles.quickMinutesBar, { backgroundColor: trayBg }]}>
            {QUICK_MINUTES.map((qm) => {
              const active = minute === qm;
              return (
                <Pressable
                  key={qm}
                  onPress={() => selectQuickMinute(qm)}
                  style={[
                    styles.quickMinuteChip,
                    active && [styles.quickMinuteChipActive, { backgroundColor: activeChipBg }],
                  ]}
                >
                  <Text
                    style={[
                      styles.quickMinuteText,
                      { color: active ? palette.primary : palette.textSecondary },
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
                ref={hourScrollRef}
                style={[styles.scrollCol, { backgroundColor: trayBg }]}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
                onLayout={(e) => {
                  hourColHeightRef.current = e.nativeEvent.layout.height;
                  if (needsInitialScrollRef.current) {
                    const initial = splitMinutes12h(initialMinutes);
                    scrollToTime(initial.hour12, initial.minute, false);
                  }
                }}
                onContentSizeChange={() => {
                  if (needsInitialScrollRef.current) {
                    const initial = splitMinutes12h(initialMinutes);
                    scrollToTime(initial.hour12, initial.minute, false);
                  }
                }}
              >
                {HOURS.map((h) => {
                  const active = h === hour12;
                  return (
                    <Pressable
                      key={h}
                      onPress={() => setHour12(h)}
                      style={[
                        styles.cell,
                        active && { backgroundColor: palette.primary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.cellText,
                          { color: active ? palette.primaryText : palette.textSecondary },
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
                ref={minuteScrollRef}
                style={[styles.scrollCol, { backgroundColor: trayBg }]}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
                onLayout={(e) => {
                  minuteColHeightRef.current = e.nativeEvent.layout.height;
                  if (needsInitialScrollRef.current) {
                    const initial = splitMinutes12h(initialMinutes);
                    scrollToTime(initial.hour12, initial.minute, false);
                  }
                }}
                onContentSizeChange={() => {
                  if (needsInitialScrollRef.current) {
                    const initial = splitMinutes12h(initialMinutes);
                    scrollToTime(initial.hour12, initial.minute, false);
                  }
                }}
              >
                {MINUTES.map((m) => {
                  const active = m === minute;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => setMinute(m)}
                      style={[
                        styles.cell,
                        active && { backgroundColor: palette.primary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.cellText,
                          { color: active ? palette.primaryText : palette.textSecondary },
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
              <Text style={[styles.colHeader, { color: palette.textMuted }]}>Period</Text>
              <View style={[styles.periodCol, { backgroundColor: trayBg }]}>
                {(['AM', 'PM'] as const).map((p) => {
                  const active = p === period;
                  return (
                    <Pressable
                      key={p}
                      onPress={() => setPeriod(p)}
                      style={[
                        styles.periodBtn,
                        active && { backgroundColor: palette.primary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.periodText,
                          { color: active ? palette.primaryText : palette.textSecondary },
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
                { backgroundColor: trayBg },
              ]}
            >
              <Text style={[styles.footerBtnText, { color: palette.textSecondary }]}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={() => onConfirm(totalMinutes, formattedPreview)}
              style={[
                styles.footerBtn,
                styles.confirmBtn,
                { backgroundColor: palette.primary },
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
    backgroundColor: 'rgba(2, 6, 23, 0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    gap: 14,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 28,
    elevation: 20,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  nowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  nowBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  previewBox: {
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: 'center',
  },
  previewText: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  quickMinutesBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    gap: 4,
  },
  quickMinuteChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
  },
  quickMinuteChipActive: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  quickMinuteText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  columnsRow: {
    flexDirection: 'row',
    gap: 10,
    height: 192,
  },
  columnWrap: {
    flex: 1,
    gap: 6,
  },
  periodWrap: {
    width: 78,
    gap: 6,
  },
  colHeader: {
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  scrollCol: {
    flex: 1,
    borderRadius: 14,
  },
  scrollContent: {
    paddingVertical: SCROLL_CONTENT_PADDING_V,
  },
  cell: {
    height: CELL_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
    marginHorizontal: 5,
    marginVertical: CELL_MARGIN_V,
  },
  cellText: {
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cellTextActive: {
    fontWeight: '800',
  },
  periodCol: {
    flex: 1,
    borderRadius: 14,
    padding: 5,
    gap: 6,
  },
  periodBtn: {
    flex: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodText: {
    fontSize: 15,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  footerBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtn: {
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  footerBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});

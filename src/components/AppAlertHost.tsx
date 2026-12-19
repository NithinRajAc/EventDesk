import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';

import { usePalette } from '@/theme/palette';
import {
  AppAlertButton,
  AppAlertTone,
  NormalizedAppAlert,
  registerAlertListener,
} from '@/utils/appAlert';

const DEFAULT_ICONS: Record<AppAlertTone, keyof typeof Ionicons.glyphMap> = {
  info: 'information-circle-outline',
  warning: 'alert-circle-outline',
  danger: 'warning-outline',
  success: 'checkmark-circle-outline',
};

export function AppAlertHost() {
  const palette = usePalette();
  const isDark = useColorScheme() === 'dark';
  const [queue, setQueue] = useState<NormalizedAppAlert[]>([]);

  const activeAlert = queue[0] ?? null;
  const scaleAnim = useRef(new Animated.Value(0.94)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    return registerAlertListener((incoming) => {
      setQueue((prev) => [...prev, incoming]);
    });
  }, []);

  useEffect(() => {
    if (!activeAlert) return;
    scaleAnim.setValue(0.94);
    opacityAnim.setValue(0);

    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        damping: 18,
        stiffness: 260,
        mass: 0.7,
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start();
  }, [activeAlert, scaleAnim, opacityAnim]);

  if (!activeAlert) return null;

  const toneColors: Record<AppAlertTone, { bg: string; fg: string }> = {
    info: { bg: palette.primarySoft, fg: palette.primary },
    warning: { bg: palette.warningSoft, fg: palette.warning },
    danger: { bg: palette.dangerSoft, fg: palette.danger },
    success: { bg: palette.successSoft, fg: palette.success },
  };

  const badgeTone = toneColors[activeAlert.tone];
  const iconName = activeAlert.icon ?? DEFAULT_ICONS[activeAlert.tone];
  const cancelBg = isDark ? '#0B1324' : '#F1F5F9';

  const closeAndRun = (button?: AppAlertButton) => {
    setQueue((prev) => prev.slice(1));
    if (button?.onPress) {
      button.onPress();
    }
  };

  const handleBackdropOrBack = () => {
    if (!activeAlert.dismissable) return;
    const cancelBtn =
      activeAlert.buttons.find((b) => b.style === 'cancel') ??
      (activeAlert.buttons.length === 1 ? activeAlert.buttons[0] : undefined);
    closeAndRun(cancelBtn);
  };

  const isStacked = activeAlert.buttons.length > 2;

  return (
    <Modal
      visible
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={handleBackdropOrBack}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdropOrBack} />

        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              borderColor: isDark ? palette.border : 'rgba(15, 23, 42, 0.08)',
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          <View style={[styles.iconBadge, { backgroundColor: badgeTone.bg }]}>
            <Ionicons name={iconName} size={26} color={badgeTone.fg} />
          </View>

          <Text style={[styles.title, { color: palette.text }]}>{activeAlert.title}</Text>

          {activeAlert.message ? (
            <Text style={[styles.message, { color: palette.textSecondary }]}>
              {activeAlert.message}
            </Text>
          ) : null}

          <View style={[styles.actionsWrap, isStacked ? styles.actionsStacked : styles.actionsRow]}>
            {activeAlert.buttons.map((button, idx) => {
              const isCancel = button.style === 'cancel';
              const isDestructive = button.style === 'destructive';

              const buttonBg = isCancel
                ? cancelBg
                : isDestructive
                  ? palette.danger
                  : palette.primary;
              const buttonTextColor = isCancel ? palette.textSecondary : '#FFFFFF';

              return (
                <Pressable
                  key={`${button.text}_${idx}`}
                  onPress={() => closeAndRun(button)}
                  style={({ pressed }) => [
                    styles.actionBtn,
                    !isStacked && styles.actionBtnFlex,
                    !isCancel &&
                      (isDestructive ? styles.destructiveElevation : styles.primaryElevation),
                    {
                      backgroundColor: buttonBg,
                      opacity: pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.actionBtnText, { color: buttonTextColor }]}
                  >
                    {button.text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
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
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 28,
    elevation: 22,
  },
  iconBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
  },
  actionsWrap: {
    width: '100%',
    marginTop: 22,
    gap: 10,
  },
  actionsRow: {
    flexDirection: 'row',
  },
  actionsStacked: {
    flexDirection: 'column',
  },
  actionBtn: {
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  actionBtnFlex: {
    flex: 1,
  },
  primaryElevation: {
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 4,
  },
  destructiveElevation: {
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 4,
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});

import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';

import { usePalette } from '@/theme/palette';

interface ZoomableImageModalProps {
  visible: boolean;
  imageUri?: string;
  driveUrl?: string;
  onClose: () => void;
  onOpenDrive?: (url: string) => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

export function ZoomableImageModal({
  visible,
  imageUri,
  driveUrl,
  onClose,
  onOpenDrive,
}: ZoomableImageModalProps) {
  const palette = usePalette();
  const { width: winWidth, height: winHeight } = Dimensions.get('window');

  const scaleAnim = useRef(new Animated.Value(1)).current;
  const txAnim = useRef(new Animated.Value(0)).current;
  const tyAnim = useRef(new Animated.Value(0)).current;

  const currentScaleRef = useRef(1);
  const baseScaleRef = useRef(1);
  const currentTxRef = useRef(0);
  const currentTyRef = useRef(0);
  const baseTxRef = useRef(0);
  const baseTyRef = useRef(0);

  const [displayScale, setDisplayScale] = useState(1);

  const animateTo = useCallback(
    (nextScale: number, nextTx: number, nextTy: number) => {
      currentScaleRef.current = nextScale;
      currentTxRef.current = nextTx;
      currentTyRef.current = nextTy;
      setDisplayScale(Number(nextScale.toFixed(1)));

      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: nextScale,
          useNativeDriver: true,
          bounciness: 0,
          speed: 24,
        }),
        Animated.spring(txAnim, {
          toValue: nextTx,
          useNativeDriver: true,
          bounciness: 0,
          speed: 24,
        }),
        Animated.spring(tyAnim, {
          toValue: nextTy,
          useNativeDriver: true,
          bounciness: 0,
          speed: 24,
        }),
      ]).start();
    },
    [scaleAnim, txAnim, tyAnim]
  );

  useEffect(() => {
    if (visible) {
      currentScaleRef.current = 1;
      baseScaleRef.current = 1;
      currentTxRef.current = 0;
      currentTyRef.current = 0;
      scaleAnim.setValue(1);
      txAnim.setValue(0);
      tyAnim.setValue(0);
      setDisplayScale(1);
    }
  }, [visible, scaleAnim, txAnim, tyAnim]);

  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onStart(() => {
        baseScaleRef.current = currentScaleRef.current;
      })
      .onUpdate((e) => {
        const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, baseScaleRef.current * e.scale));
        currentScaleRef.current = next;
        scaleAnim.setValue(next);
        setDisplayScale(Number(next.toFixed(1)));
      })
      .onFinalize(() => {
        if (currentScaleRef.current <= 1.05) {
          animateTo(1, 0, 0);
        } else {
          const maxX = ((currentScaleRef.current - 1) * winWidth) / 2;
          const maxY = ((currentScaleRef.current - 1) * (winHeight * 0.7)) / 2;
          const clampedX = Math.max(-maxX, Math.min(maxX, currentTxRef.current));
          const clampedY = Math.max(-maxY, Math.min(maxY, currentTyRef.current));
          animateTo(currentScaleRef.current, clampedX, clampedY);
        }
      });

    const pan = Gesture.Pan()
      .runOnJS(true)
      .onStart(() => {
        baseTxRef.current = currentTxRef.current;
        baseTyRef.current = currentTyRef.current;
      })
      .onUpdate((e) => {
        if (currentScaleRef.current <= 1.02) return;
        const maxX = ((currentScaleRef.current - 1) * winWidth) / 2;
        const maxY = ((currentScaleRef.current - 1) * (winHeight * 0.7)) / 2;
        const nextTx = Math.max(-maxX, Math.min(maxX, baseTxRef.current + e.translationX));
        const nextTy = Math.max(-maxY, Math.min(maxY, baseTyRef.current + e.translationY));
        currentTxRef.current = nextTx;
        currentTyRef.current = nextTy;
        txAnim.setValue(nextTx);
        tyAnim.setValue(nextTy);
      });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .runOnJS(true)
      .onEnd(() => {
        if (currentScaleRef.current > 1.1) {
          animateTo(1, 0, 0);
        } else {
          animateTo(2.5, 0, 0);
        }
      });

    return Gesture.Simultaneous(pinch, pan, doubleTap);
  }, [animateTo, scaleAnim, txAnim, tyAnim, winHeight, winWidth]);

  const handleZoomStep = (delta: number) => {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, currentScaleRef.current + delta));
    if (next <= 1.05) {
      animateTo(1, 0, 0);
    } else {
      animateTo(next, currentTxRef.current, currentTyRef.current);
    }
  };

  return (
    <Modal
      visible={visible && Boolean(imageUri)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.modalBackdrop}>
        <View style={styles.topBar}>
          <View style={styles.zoomControls}>
            <Pressable
              onPress={() => handleZoomStep(-0.75)}
              style={styles.controlBtn}
              accessibilityLabel="Zoom out"
            >
              <Ionicons name="remove" size={20} color="#FFFFFF" />
            </Pressable>
            <Pressable
              onPress={() => animateTo(1, 0, 0)}
              style={styles.zoomReadout}
              accessibilityLabel="Reset zoom"
            >
              <Text style={styles.zoomText}>{displayScale.toFixed(1)}x</Text>
            </Pressable>
            <Pressable
              onPress={() => handleZoomStep(0.75)}
              style={styles.controlBtn}
              accessibilityLabel="Zoom in"
            >
              <Ionicons name="add" size={20} color="#FFFFFF" />
            </Pressable>
          </View>

          <Pressable
            onPress={onClose}
            style={styles.closeBtn}
            accessibilityLabel="Close image viewer"
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.imageStage}>
          <GestureDetector gesture={gesture}>
            <Animated.View
              style={[
                styles.animatedWrap,
                {
                  transform: [
                    { translateX: txAnim },
                    { translateY: tyAnim },
                    { scale: scaleAnim },
                  ],
                },
              ]}
            >
              {imageUri ? (
                <Image
                  source={{ uri: imageUri }}
                  style={styles.fullImage}
                  resizeMode="contain"
                />
              ) : null}
            </Animated.View>
          </GestureDetector>
        </View>

        <View style={styles.bottomBar}>
          <Text style={styles.hintText}>Pinch or double-tap to zoom</Text>
          {driveUrl && onOpenDrive ? (
            <Pressable
              onPress={() => onOpenDrive(driveUrl)}
              style={[styles.openDriveBtn, { backgroundColor: palette.primary }]}
            >
              <Ionicons name="open-outline" size={18} color="#FFFFFF" />
              <Text style={styles.openDriveText}>Open Original in Google Drive</Text>
            </Pressable>
          ) : null}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.96)',
  },
  topBar: {
    position: 'absolute',
    top: 48,
    left: 16,
    right: 16,
    zIndex: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  zoomControls: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 999,
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 2,
  },
  controlBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomReadout: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  zoomText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  closeBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageStage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  animatedWrap: {
    width: '100%',
    height: '74%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 36,
    left: 16,
    right: 16,
    zIndex: 20,
    alignItems: 'center',
    gap: 10,
  },
  hintText: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 12,
  },
  openDriveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  openDriveText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});

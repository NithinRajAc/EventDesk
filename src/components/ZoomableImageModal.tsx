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

export interface ViewerImageItem {
  uri: string;
  driveUrl?: string;
}

interface ZoomableImageModalProps {
  visible: boolean;
  images: ViewerImageItem[];
  initialIndex: number;
  onClose: () => void;
  onOpenDrive?: (url: string) => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;

export function ZoomableImageModal({
  visible,
  images,
  initialIndex,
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

  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayScale, setDisplayScale] = useState(1);

  const totalImages = images.length;
  const currentIndexRef = useRef(0);
  currentIndexRef.current = currentIndex;

  const totalImagesRef = useRef(0);
  totalImagesRef.current = totalImages;

  const resetTransformImmediate = useCallback(() => {
    currentScaleRef.current = 1;
    baseScaleRef.current = 1;
    currentTxRef.current = 0;
    currentTyRef.current = 0;
    scaleAnim.setValue(1);
    txAnim.setValue(0);
    tyAnim.setValue(0);
    setDisplayScale(1);
  }, [scaleAnim, txAnim, tyAnim]);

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
      const safeIdx =
        totalImages > 0 ? Math.min(Math.max(0, initialIndex), totalImages - 1) : 0;
      setCurrentIndex(safeIdx);
      resetTransformImmediate();
    }
  }, [visible, initialIndex, totalImages, resetTransformImmediate]);

  const stepImage = useCallback(
    (delta: number) => {
      const count = totalImagesRef.current;
      if (count <= 1) return;
      const nextIdx = (currentIndexRef.current + delta + count) % count;
      setCurrentIndex(nextIdx);
      resetTransformImmediate();
    },
    [resetTransformImmediate]
  );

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
        if (currentScaleRef.current <= 1.02) {
          if (totalImagesRef.current > 1) {
            txAnim.setValue(e.translationX * 0.75);
          }
          return;
        }
        const maxX = ((currentScaleRef.current - 1) * winWidth) / 2;
        const maxY = ((currentScaleRef.current - 1) * (winHeight * 0.7)) / 2;
        const nextTx = Math.max(-maxX, Math.min(maxX, baseTxRef.current + e.translationX));
        const nextTy = Math.max(-maxY, Math.min(maxY, baseTyRef.current + e.translationY));
        currentTxRef.current = nextTx;
        currentTyRef.current = nextTy;
        txAnim.setValue(nextTx);
        tyAnim.setValue(nextTy);
      })
      .onFinalize((e, success) => {
        if (currentScaleRef.current <= 1.02) {
          if (success && totalImagesRef.current > 1) {
            if (e.translationX < -55 || e.velocityX < -450) {
              stepImage(1);
              return;
            }
            if (e.translationX > 55 || e.velocityX > 450) {
              stepImage(-1);
              return;
            }
          }
          animateTo(1, 0, 0);
        }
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
  }, [animateTo, scaleAnim, stepImage, txAnim, tyAnim, winHeight, winWidth]);

  const handleZoomStep = (delta: number) => {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, currentScaleRef.current + delta));
    if (next <= 1.05) {
      animateTo(1, 0, 0);
    } else {
      animateTo(next, currentTxRef.current, currentTyRef.current);
    }
  };

  const activeImage = images[currentIndex];

  return (
    <Modal
      visible={visible && Boolean(activeImage)}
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

          {totalImages > 1 ? (
            <View style={styles.counterPill}>
              <Text style={styles.counterText}>
                {currentIndex + 1} / {totalImages}
              </Text>
            </View>
          ) : null}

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
              {activeImage ? (
                <Image
                  source={{ uri: activeImage.uri }}
                  style={styles.fullImage}
                  resizeMode="contain"
                />
              ) : null}
            </Animated.View>
          </GestureDetector>

          {totalImages > 1 ? (
            <>
              <Pressable
                onPress={() => stepImage(-1)}
                style={[styles.navArrow, styles.navArrowLeft]}
                accessibilityLabel="Previous image"
              >
                <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
              </Pressable>
              <Pressable
                onPress={() => stepImage(1)}
                style={[styles.navArrow, styles.navArrowRight]}
                accessibilityLabel="Next image"
              >
                <Ionicons name="chevron-forward" size={24} color="#FFFFFF" />
              </Pressable>
            </>
          ) : null}
        </View>

        <View style={styles.bottomBar}>
          <Text style={styles.hintText}>
            {totalImages > 1
              ? 'Swipe left/right for next • Pinch or double-tap to zoom'
              : 'Pinch or double-tap to zoom'}
          </Text>
          {activeImage?.driveUrl && onOpenDrive ? (
            <Pressable
              onPress={() => onOpenDrive(activeImage.driveUrl!)}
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
  counterPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  counterText: {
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
  navArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 15,
  },
  navArrowLeft: {
    left: 12,
  },
  navArrowRight: {
    right: 12,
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
    textAlign: 'center',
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

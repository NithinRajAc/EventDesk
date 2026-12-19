import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { EventCard } from '@/components/EventCard';
import { usePalette } from '@/theme/palette';
import { EventItem } from '@/types/event';
import { hasValidTime } from '@/utils/timeSlot';

const DELETE_ACTION_WIDTH = 88;
const FULL_SWIPE_THRESHOLD = -155;

interface DraggableEventRowProps {
  event: EventItem;
  index: number;
  showTimeline: boolean;
  isFirst: boolean;
  isLast: boolean;
  isNextUpcoming: boolean;
  canDrag: boolean;
  isDragging: boolean;
  dragTranslationY: number;
  slotShiftY: number;
  onMeasure: (id: string, layout: { y: number; height: number }) => void;
  onDragStart: (id: string, index: number) => void;
  onDragMove: (translationY: number) => void;
  onDragEnd: () => void;
  onEdit: (event: EventItem) => void;
  onDelete: (event: EventItem) => void;
  onToggleCompleted: (event: EventItem) => void;
  onRetry: (event: EventItem) => void;
}

export function DraggableEventRow({
  event,
  index,
  showTimeline,
  isFirst,
  isLast,
  isNextUpcoming,
  canDrag,
  isDragging,
  dragTranslationY,
  slotShiftY,
  onMeasure,
  onDragStart,
  onDragMove,
  onDragEnd,
  onEdit,
  onDelete,
  onToggleCompleted,
  onRetry,
}: DraggableEventRowProps) {
  const palette = usePalette();
  const isDark = useColorScheme() === 'dark';
  const swipeAnim = useRef(new Animated.Value(0)).current;
  const swipeOpenRef = useRef(false);
  const swipeStartXRef = useRef(0);
  const [showDeleteBg, setShowDeleteBg] = useState(false);

  const animateSwipeTo = useCallback(
    (target: number) => {
      swipeOpenRef.current = target < 0;
      if (target < 0) {
        setShowDeleteBg(true);
      }
      Animated.spring(swipeAnim, {
        toValue: target,
        useNativeDriver: true,
        bounciness: 0,
        speed: 24,
      }).start(() => {
        if (target === 0) {
          setShowDeleteBg(false);
        }
      });
    },
    [swipeAnim]
  );

  const handleCardPress = useCallback(
    (ev: EventItem) => {
      if (swipeOpenRef.current) {
        animateSwipeTo(0);
        return;
      }
      onEdit(ev);
    },
    [animateSwipeTo, onEdit]
  );

  const handleDeletePress = useCallback(() => {
    animateSwipeTo(0);
    onDelete(event);
  }, [animateSwipeTo, event, onDelete]);

  const gesture = useMemo(() => {
    const dragPan = Gesture.Pan()
      .enabled(canDrag && !swipeOpenRef.current)
      .activateAfterLongPress(260)
      .runOnJS(true)
      .onStart(() => {
        animateSwipeTo(0);
        onDragStart(event.id, index);
      })
      .onUpdate((e) => {
        onDragMove(e.translationY);
      })
      .onFinalize(() => {
        onDragEnd();
      });

    const swipePan = Gesture.Pan()
      .enabled(!isDragging)
      .activeOffsetX([-18, 18])
      .failOffsetY([-14, 14])
      .runOnJS(true)
      .onStart(() => {
        swipeStartXRef.current = swipeOpenRef.current ? -DELETE_ACTION_WIDTH : 0;
        setShowDeleteBg(true);
      })
      .onUpdate((e) => {
        const nextX = Math.max(-185, Math.min(0, swipeStartXRef.current + e.translationX));
        swipeAnim.setValue(nextX);
      })
      .onFinalize((e, success) => {
        if (!success) {
          animateSwipeTo(swipeOpenRef.current ? -DELETE_ACTION_WIDTH : 0);
          return;
        }
        const finalX = swipeStartXRef.current + e.translationX;
        if (finalX <= FULL_SWIPE_THRESHOLD) {
          animateSwipeTo(0);
          onDelete(event);
          return;
        }
        if (finalX < -44 || e.velocityX < -450) {
          animateSwipeTo(-DELETE_ACTION_WIDTH);
          return;
        }
        animateSwipeTo(0);
      });

    return Gesture.Race(swipePan, dragPan);
  }, [
    animateSwipeTo,
    canDrag,
    event,
    index,
    isDragging,
    onDelete,
    onDragEnd,
    onDragMove,
    onDragStart,
    swipeAnim,
  ]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    onMeasure(event.id, { y, height });
  };

  const translateY = isDragging ? dragTranslationY : slotShiftY;
  const isCompleted = Boolean(event.completed);
  const isTimed = hasValidTime(event.time);
  const lineColor = isCompleted
    ? palette.success
    : isDark
      ? 'rgba(96, 165, 250, 0.5)'
      : 'rgba(37, 99, 235, 0.35)';

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.row,
        {
          zIndex: isDragging ? 999 : 1,
          transform: [{ translateY }, { scale: isDragging ? 1.02 : 1 }],
        },
      ]}
    >
      {/* Compact Continuous Vertical Timeline Rail */}
      {showTimeline ? (
        <View style={styles.timelineRail}>
          <View
            style={[
              styles.railSegmentTop,
              isCompleted && styles.railSegmentTopCompleted,
              isFirst && styles.railSegmentFirst,
              isFirst && isCompleted && styles.railSegmentFirstCompleted,
              { backgroundColor: isDragging ? 'transparent' : lineColor },
            ]}
          />

          {isCompleted ? (
            <View style={[styles.nodeCompleted, { backgroundColor: palette.success }]}>
              <Ionicons name="checkmark" size={9} color="#FFFFFF" />
            </View>
          ) : isNextUpcoming ? (
            <View
              style={[
                styles.nodeNextHalo,
                { backgroundColor: palette.primarySoft, borderColor: palette.primary },
              ]}
            >
              <View style={[styles.nodeNextDot, { backgroundColor: palette.primary }]} />
            </View>
          ) : isTimed ? (
            <View
              style={[
                styles.nodeTimed,
                { backgroundColor: palette.card, borderColor: palette.primary },
              ]}
            />
          ) : (
            <View
              style={[
                styles.nodeUntimed,
                { backgroundColor: palette.bg, borderColor: palette.textMuted },
              ]}
            />
          )}

          <View
            style={[
              styles.railSegmentBottom,
              isLast && styles.railSegmentLast,
              { backgroundColor: isDragging ? 'transparent' : lineColor },
            ]}
          />
        </View>
      ) : null}

      {/* Swipeable + Draggable Event Card */}
      <View style={styles.cardSlot}>
        <View style={styles.cardInner}>
          {showDeleteBg && !isDragging ? (
            <View
              style={[
                styles.deleteBackdrop,
                {
                  backgroundColor: palette.danger,
                  borderRadius: isCompleted ? 14 : 16,
                },
              ]}
            >
              <Pressable
                onPress={handleDeletePress}
                style={styles.deleteAction}
                accessibilityLabel="Delete event"
              >
                <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
                <Text style={styles.deleteText}>Delete</Text>
              </Pressable>
            </View>
          ) : null}

          <GestureDetector gesture={gesture}>
            <Animated.View style={{ transform: [{ translateX: swipeAnim }] }}>
              <EventCard
                event={event}
                isDragging={isDragging}
                isNextUpcoming={isNextUpcoming}
                onPress={handleCardPress}
                onToggleCompleted={onToggleCompleted}
                onRetry={onRetry}
              />
            </Animated.View>
          </GestureDetector>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  timelineRail: {
    width: 18,
    alignItems: 'center',
  },
  railSegmentTop: {
    width: 2.5,
    height: 26,
  },
  railSegmentTopCompleted: {
    height: 20,
  },
  railSegmentFirst: {
    marginTop: 6,
    height: 20,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  railSegmentFirstCompleted: {
    height: 14,
  },
  railSegmentBottom: {
    width: 2.5,
    flex: 1,
  },
  railSegmentLast: {
    marginBottom: 6,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  nodeCompleted: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeNextHalo: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeNextDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  nodeTimed: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 2.5,
  },
  nodeUntimed: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderStyle: 'dashed',
  },
  cardSlot: {
    flex: 1,
    paddingVertical: 6,
  },
  cardInner: {
    position: 'relative',
    borderRadius: 16,
  },
  deleteBackdrop: {
    position: 'absolute',
    top: 1,
    right: 0,
    bottom: 1,
    left: 16,
    borderRadius: 16,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  deleteAction: {
    width: DELETE_ACTION_WIDTH,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  deleteText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});

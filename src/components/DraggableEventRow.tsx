import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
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
  const lineColor = isCompleted ? palette.successSoft : palette.border;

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
      {/* Vertical Timeline Rail */}
      <View style={styles.timelineRail}>
        <View
          style={[
            styles.railSegmentTop,
            { backgroundColor: isFirst || isDragging ? 'transparent' : lineColor },
          ]}
        />

        {isCompleted ? (
          <View style={[styles.nodeCompleted, { backgroundColor: palette.success }]}>
            <Ionicons name="checkmark" size={10} color="#FFFFFF" />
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
            { backgroundColor: isLast || isDragging ? 'transparent' : lineColor },
          ]}
        />
      </View>

      {/* Swipeable + Draggable Event Card */}
      <View style={styles.cardSlot}>
        {showDeleteBg && !isDragging ? (
          <View style={[styles.deleteBackdrop, { backgroundColor: palette.danger }]}>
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
              isDraggable={canDrag}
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
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingVertical: 6,
    gap: 10,
  },
  timelineRail: {
    width: 22,
    alignItems: 'center',
  },
  railSegmentTop: {
    width: 2,
    height: 20,
  },
  railSegmentBottom: {
    width: 2,
    flex: 1,
  },
  nodeCompleted: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeNextHalo: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeNextDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  nodeTimed: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2.5,
  },
  nodeUntimed: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderStyle: 'dashed',
  },
  cardSlot: {
    flex: 1,
    position: 'relative',
    borderRadius: 16,
  },
  deleteBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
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

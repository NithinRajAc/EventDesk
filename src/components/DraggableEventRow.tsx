import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { EventCard } from '@/components/EventCard';
import { usePalette } from '@/theme/palette';
import { EventItem } from '@/types/event';

const DELETE_ACTION_WIDTH = 88;
const FULL_SWIPE_THRESHOLD = -155;

interface DraggableEventRowProps {
  event: EventItem;
  index: number;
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
            onPress={handleCardPress}
            onToggleCompleted={onToggleCompleted}
            onRetry={onRetry}
          />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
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

import React, { useMemo } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { EventCard } from '@/components/EventCard';
import { EventItem } from '@/types/event';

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
  onRetry: (event: EventItem) => void;
  onPreviewImage: (imageUri: string, driveUrl?: string) => void;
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
  onRetry,
  onPreviewImage,
}: DraggableEventRowProps) {
  const gesture = useMemo(() => {
    return Gesture.Pan()
      .enabled(canDrag)
      .activateAfterLongPress(260)
      .runOnJS(true)
      .onStart(() => {
        onDragStart(event.id, index);
      })
      .onUpdate((e) => {
        onDragMove(e.translationY);
      })
      .onFinalize(() => {
        onDragEnd();
      });
  }, [canDrag, event.id, index, onDragStart, onDragMove, onDragEnd]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    onMeasure(event.id, { y, height });
  };

  const translateY = isDragging ? dragTranslationY : slotShiftY;

  return (
    <GestureDetector gesture={gesture}>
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
        <EventCard
          event={event}
          isDraggable={canDrag}
          isDragging={isDragging}
          onEdit={onEdit}
          onDelete={onDelete}
          onRetry={onRetry}
          onPreviewImage={onPreviewImage}
        />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'relative',
  },
});

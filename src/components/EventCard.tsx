import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { getCategoryMeta } from '@/constants/categories';
import { usePalette } from '@/theme/palette';
import { EventItem } from '@/types/event';
import { displayTimeOnly } from '@/utils/timeSlot';

interface EventCardProps {
  event: EventItem;
  isDraggable?: boolean;
  isDragging?: boolean;
  isNextUpcoming?: boolean;
  onPress: (event: EventItem) => void;
  onToggleCompleted: (event: EventItem) => void;
  onRetry: (event: EventItem) => void;
}

export function EventCard({
  event,
  isDraggable = false,
  isDragging = false,
  isNextUpcoming = false,
  onPress,
  onToggleCompleted,
  onRetry,
}: EventCardProps) {
  const palette = usePalette();
  const isDark = useColorScheme() === 'dark';
  const categoryMeta = getCategoryMeta(event.category, isDark);
  const isCompleted = Boolean(event.completed);
  const isGame = categoryMeta?.id === 'game';
  const firstPos = isGame ? (event.firstPosition ?? '').trim() : '';
  const secondPos = isGame ? (event.secondPosition ?? '').trim() : '';
  const hasPositions = Boolean(firstPos || secondPos);

  const participantList = event.participants
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const statusConfig =
    event.syncStatus === 'synced'
      ? {
          label: 'Synced',
          color: palette.success,
          bg: palette.successSoft,
          icon: 'checkmark-circle' as const,
        }
      : event.syncStatus === 'error'
        ? {
            label: 'Retry',
            color: palette.danger,
            bg: palette.dangerSoft,
            icon: 'refresh-circle' as const,
          }
        : {
            label: 'Pending',
            color: palette.warning,
            bg: palette.warningSoft,
            icon: 'time' as const,
          };

  if (isCompleted) {
    return (
      <Pressable
        onPress={() => onPress(event)}
        style={({ pressed }) => [
          styles.completedCard,
          {
            backgroundColor: palette.cardElevated,
            borderColor: isDragging ? palette.primary : palette.border,
            opacity: pressed && !isDragging ? 0.92 : 1,
          },
          isDragging && styles.draggingCard,
        ]}
      >
        <Pressable
          onPress={() => onToggleCompleted(event)}
          hitSlop={8}
          accessibilityLabel="Mark event as not completed"
        >
          <Ionicons name="checkmark-circle" size={21} color={palette.success} />
        </Pressable>

        <View style={styles.completedInfo}>
          <Text
            style={[styles.completedTitle, { color: palette.textSecondary }]}
            numberOfLines={1}
          >
            {event.program}
          </Text>
          {event.time || categoryMeta || hasPositions ? (
            <View style={styles.completedMeta}>
              {categoryMeta ? (
                <Ionicons name={categoryMeta.icon} size={12} color={categoryMeta.color} />
              ) : null}
              {event.time ? (
                <Text style={[styles.completedTime, { color: palette.textMuted }]}>
                  {displayTimeOnly(event.time)}
                </Text>
              ) : null}
              {hasPositions ? (
                <Text style={[styles.completedWinners, { color: palette.warning }]} numberOfLines={1}>
                  {[firstPos ? `1st: ${firstPos}` : '', secondPos ? `2nd: ${secondPos}` : '']
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {event.syncStatus !== 'synced' ? (
          <Pressable
            onPress={() => onRetry(event)}
            style={[styles.donePill, { backgroundColor: statusConfig.bg }]}
            accessibilityLabel="Retry sync"
          >
            <Text style={[styles.donePillText, { color: statusConfig.color }]}>
              {statusConfig.label}
            </Text>
          </Pressable>
        ) : (
          <View style={[styles.donePill, { backgroundColor: palette.successSoft }]}>
            <Text style={[styles.donePillText, { color: palette.success }]}>Done</Text>
          </View>
        )}
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={() => onPress(event)}
      style={({ pressed }) => [
        styles.card,
        isNextUpcoming && styles.nextUpcomingCard,
        {
          backgroundColor: palette.card,
          borderColor: isDragging || isNextUpcoming ? palette.primary : palette.border,
          opacity: pressed && !isDragging ? 0.95 : 1,
        },
        isDragging && styles.draggingCard,
      ]}
    >
      <View style={styles.headerRow}>
        <Pressable
          onPress={() => onToggleCompleted(event)}
          hitSlop={8}
          style={styles.checkBtn}
          accessibilityLabel="Mark event as completed"
        >
          <Ionicons
            name="ellipse-outline"
            size={24}
            color={palette.textMuted}
          />
        </Pressable>

        <View style={styles.titleBlock}>
          <Text
            style={[styles.program, { color: palette.text }]}
            numberOfLines={2}
          >
            {event.program}
          </Text>

          {(categoryMeta || event.time || isDraggable || isNextUpcoming) && (
            <View style={styles.metaLine}>
              {isNextUpcoming ? (
                <View style={[styles.upNextPill, { backgroundColor: palette.primarySoft }]}>
                  <Text style={[styles.upNextText, { color: palette.primary }]}>Up Next</Text>
                </View>
              ) : null}

              {categoryMeta ? (
                <View
                  style={[
                    styles.categoryPill,
                    {
                      backgroundColor: categoryMeta.bg,
                      borderColor: categoryMeta.color,
                    },
                  ]}
                >
                  <Ionicons name={categoryMeta.icon} size={13} color={categoryMeta.color} />
                  <Text style={[styles.categoryPillText, { color: categoryMeta.color }]}>
                    {categoryMeta.label}
                  </Text>
                </View>
              ) : null}

              {event.time ? (
                <View style={styles.timeRow}>
                  <Ionicons name="time-outline" size={14} color={palette.primary} />
                  <Text style={[styles.time, { color: palette.textSecondary }]}>
                    {displayTimeOnly(event.time)}
                  </Text>
                </View>
              ) : isDraggable ? (
                <View style={styles.timeRow}>
                  <Ionicons name="reorder-three-outline" size={15} color={palette.textMuted} />
                  <Text style={[styles.dragHint, { color: palette.textMuted }]}>
                    No time • Hold to move
                  </Text>
                </View>
              ) : null}
            </View>
          )}
        </View>

        {event.syncStatus !== 'synced' ? (
          <Pressable
            onPress={() => onRetry(event)}
            style={[styles.badge, { backgroundColor: statusConfig.bg }]}
            accessibilityLabel="Retry sync"
          >
            <Ionicons name={statusConfig.icon} size={13} color={statusConfig.color} />
            <Text style={[styles.badgeText, { color: statusConfig.color }]}>
              {statusConfig.label}
            </Text>
          </Pressable>
        ) : (
          <View style={[styles.badge, { backgroundColor: statusConfig.bg }]}>
            <Ionicons name={statusConfig.icon} size={13} color={statusConfig.color} />
            <Text style={[styles.badgeText, { color: statusConfig.color }]}>
              {statusConfig.label}
            </Text>
          </View>
        )}
      </View>

      {hasPositions ? (
        <View style={styles.winnersRow}>
          {firstPos ? (
            <View style={[styles.winnerPill, { backgroundColor: palette.warningSoft }]}>
              <Ionicons name="trophy" size={12} color={palette.warning} />
              <Text style={[styles.winnerText, { color: palette.warning }]} numberOfLines={1}>
                1st: {firstPos}
              </Text>
            </View>
          ) : null}
          {secondPos ? (
            <View style={[styles.winnerPill, { backgroundColor: palette.cardElevated }]}>
              <Ionicons name="ribbon" size={12} color={palette.textSecondary} />
              <Text style={[styles.winnerText, { color: palette.textSecondary }]} numberOfLines={1}>
                2nd: {secondPos}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {participantList.length > 0 ? (
        <View style={styles.participantsWrap}>
          <Ionicons
            name="people-outline"
            size={15}
            color={palette.textSecondary}
            style={styles.peopleIcon}
          />
          <View style={styles.chipsRow}>
            {participantList.map((name, idx) => (
              <View
                key={`${name}-${idx}`}
                style={[styles.chip, { backgroundColor: palette.cardElevated }]}
              >
                <Text style={[styles.chipText, { color: palette.textSecondary }]}>{name}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  nextUpcomingCard: {
    borderWidth: 1.5,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 5,
  },
  completedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  completedInfo: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 2,
  },
  completedTitle: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'line-through',
  },
  completedMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  completedTime: {
    fontSize: 12,
    fontWeight: '500',
  },
  completedWinners: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '600',
  },
  donePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  donePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  draggingCard: {
    borderWidth: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  checkBtn: {
    paddingTop: 1,
  },
  titleBlock: {
    flex: 1,
    gap: 6,
  },
  metaLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  upNextPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  upNextText: {
    fontSize: 11,
    fontWeight: '800',
  },
  program: {
    fontSize: 17,
    fontWeight: '700',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  time: {
    fontSize: 13,
    fontWeight: '500',
  },
  dragHint: {
    fontSize: 12,
    fontWeight: '500',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  participantsWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  peopleIcon: {
    marginTop: 4,
  },
  chipsRow: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '500',
  },
  winnersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  winnerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    maxWidth: '100%',
  },
  winnerText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
});

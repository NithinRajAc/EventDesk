import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { AudioPlayerBar } from '@/components/AudioPlayerBar';
import { usePalette } from '@/theme/palette';
import { EventItem } from '@/types/event';
import { getDisplayImageUrl } from '@/utils/driveMedia';
import { displayTimeOnly } from '@/utils/timeSlot';

interface EventCardProps {
  event: EventItem;
  isDraggable?: boolean;
  isDragging?: boolean;
  onEdit: (event: EventItem) => void;
  onDelete: (event: EventItem) => void;
  onRetry: (event: EventItem) => void;
  onPreviewImage: (imageUri: string, driveUrl?: string) => void;
}

export function EventCard({
  event,
  isDraggable = false,
  isDragging = false,
  onEdit,
  onDelete,
  onRetry,
  onPreviewImage,
}: EventCardProps) {
  const palette = usePalette();
  const [imageError, setImageError] = useState(false);

  const imageUri = event.localImageUri || getDisplayImageUrl(event.imageUrl);
  const audioUri = event.localAudioUri || event.audioUrl;

  const participantList = event.participants
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  const statusConfig =
    event.syncStatus === 'synced'
      ? { label: 'Synced', color: palette.success, bg: palette.successSoft, icon: 'checkmark-circle' as const }
      : event.syncStatus === 'error'
        ? { label: 'Sync Failed', color: palette.danger, bg: palette.dangerSoft, icon: 'alert-circle' as const }
        : { label: 'Pending Sync', color: palette.warning, bg: palette.warningSoft, icon: 'time' as const };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.card,
          borderColor: isDragging ? palette.primary : palette.border,
        },
        isDragging && styles.draggingCard,
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={[styles.program, { color: palette.text }]}>{event.program}</Text>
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
                No time • Hold & drag to move
              </Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.badge, { backgroundColor: statusConfig.bg }]}>
          <Ionicons name={statusConfig.icon} size={13} color={statusConfig.color} />
          <Text style={[styles.badgeText, { color: statusConfig.color }]}>
            {statusConfig.label}
          </Text>
        </View>
      </View>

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

      {imageUri ? (
        imageError ? (
          <Pressable
            onPress={() => {
              if (event.imageUrl) {
                void WebBrowser.openBrowserAsync(event.imageUrl);
              }
            }}
            style={[
              styles.imageFallback,
              { backgroundColor: palette.cardElevated, borderColor: palette.border },
            ]}
          >
            <Ionicons name="image-outline" size={20} color={palette.primary} />
            <Text style={[styles.fallbackText, { color: palette.primary }]}>
              View attached image in Google Drive
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => onPreviewImage(imageUri, event.imageUrl)}
            style={styles.imageContainer}
          >
            <Image
              source={{ uri: imageUri }}
              style={styles.image}
              resizeMode="cover"
              onError={() => setImageError(true)}
            />
            {event.imageUrl ? (
              <Pressable
                onPress={() => WebBrowser.openBrowserAsync(event.imageUrl!)}
                style={styles.drivePill}
              >
                <Ionicons name="logo-google" size={12} color="#FFFFFF" />
                <Text style={styles.drivePillText}>Drive</Text>
              </Pressable>
            ) : null}
          </Pressable>
        )
      ) : null}

      {audioUri ? (
        <AudioPlayerBar
          sourceUri={audioUri}
          driveShareUrl={event.audioUrl}
          label={event.audioUrl ? 'Drive Audio Recording' : 'Local Audio Attachment'}
        />
      ) : null}

      <View style={[styles.footerRow, { borderTopColor: palette.border }]}>
        <Text style={[styles.rowMeta, { color: palette.textMuted }]}>
          {event.rowNumber ? `Sheet Row #${event.rowNumber}` : 'Local Draft'}
        </Text>

        <View style={styles.actions}>
          {event.syncStatus !== 'synced' ? (
            <Pressable
              onPress={() => onRetry(event)}
              style={[styles.actionBtn, { backgroundColor: palette.primarySoft }]}
            >
              <Ionicons name="cloud-upload-outline" size={15} color={palette.primary} />
              <Text style={[styles.actionText, { color: palette.primary }]}>Retry</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => onEdit(event)}
            style={[styles.actionBtn, { backgroundColor: palette.cardElevated }]}
          >
            <Ionicons name="create-outline" size={15} color={palette.textSecondary} />
            <Text style={[styles.actionText, { color: palette.textSecondary }]}>Edit</Text>
          </Pressable>

          <Pressable
            onPress={() => onDelete(event)}
            style={[styles.actionBtn, { backgroundColor: palette.dangerSoft }]}
          >
            <Ionicons name="trash-outline" size={15} color={palette.danger} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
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
  titleBlock: {
    flex: 1,
    gap: 4,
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
  imageContainer: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: 180,
    borderRadius: 12,
  },
  drivePill: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  drivePillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  imageFallback: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  fallbackText: {
    fontSize: 13,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
  },
  rowMeta: {
    fontSize: 12,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '600',
  },
});

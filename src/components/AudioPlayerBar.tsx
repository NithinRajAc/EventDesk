import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as WebBrowser from 'expo-web-browser';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePalette } from '@/theme/palette';
import { getPlayableAudioUrl } from '@/utils/driveMedia';

interface AudioPlayerBarProps {
  sourceUri: string;
  driveShareUrl?: string;
  label?: string;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function AudioPlayerBar({ sourceUri, driveShareUrl, label }: AudioPlayerBarProps) {
  const palette = usePalette();
  const playableUrl = getPlayableAudioUrl(sourceUri) ?? sourceUri;
  const player = useAudioPlayer(playableUrl);
  const status = useAudioPlayerStatus(player);

  const togglePlay = () => {
    if (status.playing) {
      player.pause();
    } else {
      if (status.duration > 0 && status.currentTime >= status.duration - 0.1) {
        player.seekTo(0);
      }
      player.play();
    }
  };

  const progress =
    status.duration > 0 ? Math.min(1, Math.max(0, status.currentTime / status.duration)) : 0;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: palette.cardElevated, borderColor: palette.border },
      ]}
    >
      <Pressable
        onPress={togglePlay}
        style={[styles.playButton, { backgroundColor: palette.primary }]}
        accessibilityLabel={status.playing ? 'Pause audio' : 'Play audio'}
      >
        <Ionicons
          name={status.playing ? 'pause' : 'play'}
          size={18}
          color={palette.primaryText}
        />
      </Pressable>

      <View style={styles.meta}>
        <View style={styles.topRow}>
          <Text style={[styles.label, { color: palette.text }]} numberOfLines={1}>
            {label || 'Event Audio'}
          </Text>
          <Text style={[styles.timeText, { color: palette.textSecondary }]}>
            {formatSeconds(status.currentTime)}
            {status.duration > 0 ? ` / ${formatSeconds(status.duration)}` : ''}
          </Text>
        </View>
        <View style={[styles.track, { backgroundColor: palette.border }]}>
          <View
            style={[
              styles.fill,
              { backgroundColor: palette.primary, width: `${Math.round(progress * 100)}%` },
            ]}
          />
        </View>
      </View>

      {driveShareUrl ? (
        <Pressable
          onPress={() => WebBrowser.openBrowserAsync(driveShareUrl)}
          style={styles.externalBtn}
          accessibilityLabel="Open audio in Google Drive"
        >
          <Ionicons name="open-outline" size={18} color={palette.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  playButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    flex: 1,
    gap: 6,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  timeText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 2,
  },
  externalBtn: {
    padding: 6,
  },
});

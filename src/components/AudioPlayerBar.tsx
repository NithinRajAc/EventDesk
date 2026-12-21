import { Ionicons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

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
  const player = useAudioPlayer(playableUrl, { keepAudioSessionActive: true });
  const status = useAudioPlayerStatus(player);

  const trackWidthRef = useRef(0);
  const scrubFractionRef = useRef<number | null>(null);
  const [trackWidth, setTrackWidth] = useState(0);
  const [scrubFraction, setScrubFraction] = useState<number | null>(null);

  const durationRef = useRef(0);
  durationRef.current = status.duration;

  useEffect(() => {
    return () => {
      if (Platform.OS !== 'web') {
        try {
          player.clearLockScreenControls();
        } catch {
          // Player may already be released on unmount
        }
      }
    };
  }, [player]);

  const togglePlay = async () => {
    if (status.playing) {
      player.pause();
      return;
    }

    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
        allowsRecording: false,
      });
    } catch {
      // Continue playback even if platform audio mode is unsupported (e.g. web)
    }

    if (Platform.OS !== 'web') {
      try {
        player.setActiveForLockScreen(
          true,
          { title: label || 'Event Audio' },
          { showSeekBackward: true, showSeekForward: true }
        );
      } catch {
        // Ignore if lock screen controls cannot be activated
      }
    }

    if (status.duration > 0 && status.currentTime >= status.duration - 0.1) {
      await player.seekTo(0);
    }
    player.play();
  };

  const clampFraction = useCallback((x: number): number => {
    const width = trackWidthRef.current;
    if (width <= 0) return 0;
    return Math.min(1, Math.max(0, x / width));
  }, []);

  const commitSeek = useCallback((fraction: number) => {
    const dur = durationRef.current;
    if (dur <= 0) return;
    const targetSec = Math.min(dur, Math.max(0, fraction * dur));
    void player.seekTo(targetSec);
  }, [player]);

  const seekGesture = useMemo(() => {
    const tap = Gesture.Tap()
      .enabled(status.duration > 0)
      .runOnJS(true)
      .onEnd((e) => {
        const frac = clampFraction(e.x);
        commitSeek(frac);
      });

    const pan = Gesture.Pan()
      .enabled(status.duration > 0)
      .activeOffsetX([-3, 3])
      .runOnJS(true)
      .onStart((e) => {
        const frac = clampFraction(e.x);
        scrubFractionRef.current = frac;
        setScrubFraction(frac);
      })
      .onUpdate((e) => {
        const frac = clampFraction(e.x);
        scrubFractionRef.current = frac;
        setScrubFraction(frac);
      })
      .onFinalize((e, success) => {
        const finalFrac =
          scrubFractionRef.current ?? (success ? clampFraction(e.x) : null);
        scrubFractionRef.current = null;
        setScrubFraction(null);
        if (finalFrac !== null) {
          commitSeek(finalFrac);
        }
      });

    return Gesture.Race(pan, tap);
  }, [clampFraction, commitSeek, status.duration]);

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    trackWidthRef.current = width;
    setTrackWidth(width);
  };

  const liveProgress =
    status.duration > 0 ? Math.min(1, Math.max(0, status.currentTime / status.duration)) : 0;
  const displayProgress = scrubFraction ?? liveProgress;
  const displayTimeSec =
    scrubFraction !== null && status.duration > 0
      ? scrubFraction * status.duration
      : status.currentTime;

  const thumbSize = scrubFraction !== null ? 16 : 13;
  const thumbLeft =
    trackWidth > 0
      ? Math.min(Math.max(0, displayProgress * trackWidth - thumbSize / 2), trackWidth - thumbSize)
      : 0;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: palette.cardElevated, borderColor: palette.border },
      ]}
    >
      <Pressable
        onPress={() => void togglePlay()}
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
            {formatSeconds(displayTimeSec)}
            {status.duration > 0 ? ` / ${formatSeconds(status.duration)}` : ''}
          </Text>
        </View>

        <GestureDetector gesture={seekGesture}>
          <View
            onLayout={handleTrackLayout}
            style={styles.seekHitArea}
            accessibilityRole="adjustable"
            accessibilityLabel="Seek audio position"
          >
            <View style={[styles.track, { backgroundColor: palette.border }]}>
              <View
                style={[
                  styles.fill,
                  {
                    backgroundColor: palette.primary,
                    width: `${Math.round(displayProgress * 100)}%`,
                  },
                ]}
              />
            </View>
            {status.duration > 0 && trackWidth > 0 ? (
              <View
                style={[
                  styles.thumb,
                  {
                    backgroundColor: palette.primary,
                    width: thumbSize,
                    height: thumbSize,
                    borderRadius: thumbSize / 2,
                    left: thumbLeft,
                  },
                ]}
              />
            ) : null}
          </View>
        </GestureDetector>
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
    gap: 2,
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
  seekHitArea: {
    height: 24,
    justifyContent: 'center',
    position: 'relative',
  },
  track: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
  thumb: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
    elevation: 3,
  },
  externalBtn: {
    padding: 6,
  },
});

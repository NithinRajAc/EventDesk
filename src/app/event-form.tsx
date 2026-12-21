import { Ionicons } from '@expo/vector-icons';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { AudioPlayerBar } from '@/components/AudioPlayerBar';
import { TimePickerModal } from '@/components/TimePickerModal';
import { ViewerImageItem, ZoomableImageModal } from '@/components/ZoomableImageModal';
import { EVENT_CATEGORIES, normalizeCategory } from '@/constants/categories';
import { useEvents } from '@/context/EventContext';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { usePalette } from '@/theme/palette';
import { EventCategory, MediaAttachment } from '@/types/event';
import { showAppAlert } from '@/utils/appAlert';
import { confirmAction } from '@/utils/confirm';
import {
  getDisplayImageUrl,
  inferMimeType,
  joinImageUrls,
  MAX_EVENT_IMAGES,
  parseImageUrls,
} from '@/utils/driveMedia';
import { shareMediaOnWhatsApp } from '@/utils/whatsappShare';
import {
  displayTimeOnly,
  formatMinutesToTime,
  getCurrentRoundedMinutes,
  parseTimeToMinutes,
} from '@/utils/timeSlot';
import {
  extractYouTubeId,
  getYouTubeEmbedHtml,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  getYouTubeWatchUrl,
  YOUTUBE_EMBED_ORIGIN,
} from '@/utils/youtube';

type ImageEntry =
  | { kind: 'remote'; id: string; url: string; displayUri: string }
  | { kind: 'local'; id: string; attachment: MediaAttachment; isExistingPending?: boolean };

type MeasurableNode = {
  measureLayout: (
    relativeToNativeComponentRef: React.ComponentRef<typeof View>,
    onSuccess: (left: number, top: number, width: number, height: number) => void,
    onFail?: () => void
  ) => void;
};

function formatDurationMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function EventFormScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  const { eventId } = useLocalSearchParams<{ eventId?: string }>();
  const { events, isSaving, addEvent, updateEvent } = useEvents();

  const existingEvent = useMemo(
    () => (eventId ? events.find((e) => e.id === eventId) : undefined),
    [eventId, events]
  );

  const isEditing = Boolean(existingEvent);

  const [program, setProgram] = useState('');
  const [category, setCategory] = useState<EventCategory | undefined>(undefined);
  const [firstPosition, setFirstPosition] = useState('');
  const [secondPosition, setSecondPosition] = useState('');
  const [completed, setCompleted] = useState(false);
  const [time, setTime] = useState('');
  const [participants, setParticipants] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isPlayingYoutube, setIsPlayingYoutube] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [imageEntries, setImageEntries] = useState<ImageEntry[]>([]);
  const [selectedImageIds, setSelectedImageIds] = useState<string[]>([]);
  const [newAudio, setNewAudio] = useState<MediaAttachment | null | undefined>(undefined);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder, 300);
  const hydratedEventIdRef = useRef<string | null>(null);

  const keyboardHeight = useKeyboardHeight();
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const scrollContentRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const scrollOffsetRef = useRef(0);
  const focusedFieldKeyRef = useRef<string | null>(null);
  const fieldRefs = useRef<Record<string, MeasurableNode | null>>({});
  const keyboardHeightRef = useRef(keyboardHeight);
  const prevKeyboardHeightRef = useRef(0);
  keyboardHeightRef.current = keyboardHeight;

  const ensureFieldAboveKeyboard = useCallback((fieldKey: string, kbHeight: number) => {
    const sv = scrollViewRef.current;
    const content = scrollContentRef.current;
    const node = fieldRefs.current[fieldKey];
    if (!sv || !content || !node || kbHeight <= 0) return;

    sv.measureInWindow((_sx, svY, _sw, svHeight) => {
      node.measureLayout(
        content,
        (_fx, fieldTop, _fw, fieldHeight) => {
          const screenHeight = Dimensions.get('window').height;
          const visibleHeight =
            Platform.OS === 'android'
              ? Math.min(svHeight, Math.max(200, screenHeight - svY - kbHeight))
              : svHeight;

          const fieldBottom = fieldTop + fieldHeight;
          const desiredClearance = 56;
          const currentScrollY = scrollOffsetRef.current;

          if (fieldBottom > currentScrollY + visibleHeight - desiredClearance) {
            const targetY = Math.max(0, fieldBottom - (visibleHeight - desiredClearance));
            sv.scrollTo({ y: targetY, animated: true });
          } else if (fieldTop < currentScrollY + 16) {
            sv.scrollTo({ y: Math.max(0, fieldTop - 16), animated: true });
          }
        },
        () => {}
      );
    });
  }, []);

  useEffect(() => {
    const wasHidden = prevKeyboardHeightRef.current === 0;
    prevKeyboardHeightRef.current = keyboardHeight;
    const activeKey = focusedFieldKeyRef.current;

    if (wasHidden && keyboardHeight > 0 && activeKey) {
      const timer = setTimeout(() => {
        ensureFieldAboveKeyboard(activeKey, keyboardHeight);
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [keyboardHeight, ensureFieldAboveKeyboard]);

  const handleFieldFocus = useCallback(
    (fieldKey: string) => {
      focusedFieldKeyRef.current = fieldKey;
      if (keyboardHeightRef.current > 0) {
        ensureFieldAboveKeyboard(fieldKey, keyboardHeightRef.current);
      }
    },
    [ensureFieldAboveKeyboard]
  );

  const handleFieldBlur = useCallback((fieldKey: string) => {
    if (focusedFieldKeyRef.current === fieldKey) {
      focusedFieldKeyRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!existingEvent) return;
    // Hydrate form state once per event so background Sheets sync (e.g. on returning
    // from Camera/Gallery) never overwrites unsaved edits or newly picked media.
    if (hydratedEventIdRef.current === existingEvent.id) return;
    hydratedEventIdRef.current = existingEvent.id;

    setProgram(existingEvent.program);
    setCategory(normalizeCategory(existingEvent.category));
    setFirstPosition(existingEvent.firstPosition ?? '');
    setSecondPosition(existingEvent.secondPosition ?? '');
    setCompleted(Boolean(existingEvent.completed));
    setTime(displayTimeOnly(existingEvent.time));
    setParticipants(existingEvent.participants);
    setYoutubeUrl(existingEvent.youtubeUrl ?? '');

    const remoteUrls = parseImageUrls(existingEvent.imageUrls ?? existingEvent.imageUrl);
    const remoteEntries: ImageEntry[] = remoteUrls.map((url, idx) => ({
      kind: 'remote',
      id: `remote_${idx}_${url}`,
      url,
      displayUri: getDisplayImageUrl(url) ?? url,
    }));

    const localUris =
      existingEvent.localImageUris ??
      (existingEvent.localImageUri ? [existingEvent.localImageUri] : []);
    const localEntries: ImageEntry[] =
      existingEvent.syncStatus !== 'synced'
        ? localUris.slice(0, Math.max(0, MAX_EVENT_IMAGES - remoteEntries.length)).map((uri, idx) => ({
            kind: 'local',
            id: `local_${idx}_${uri}`,
            isExistingPending: true,
            attachment: {
              uri,
              fileName: `image_${existingEvent.id}_${idx + 1}.jpg`,
              mimeType: inferMimeType(uri, 'image'),
            },
          }))
        : [];

    setImageEntries([...remoteEntries, ...localEntries].slice(0, MAX_EVENT_IMAGES));
  }, [existingEvent]);

  const selectedMinutes = useMemo(() => {
    return parseTimeToMinutes(time) ?? getCurrentRoundedMinutes(5);
  }, [time]);

  const youtubeVideoId = useMemo(() => extractYouTubeId(youtubeUrl), [youtubeUrl]);
  const hasYoutubeInput = youtubeUrl.trim().length > 0;
  const isYoutubeInvalid = hasYoutubeInput && !youtubeVideoId;

  const currentAudioPreviewUri =
    newAudio === null
      ? undefined
      : newAudio?.uri || existingEvent?.localAudioUri || existingEvent?.audioUrl;

  const appendPickedAssets = (assets: ImagePicker.ImagePickerAsset[], prefix: string) => {
    setImageEntries((prev) => {
      const remaining = Math.max(0, MAX_EVENT_IMAGES - prev.length);
      if (remaining === 0) return prev;
      const additions: ImageEntry[] = assets.slice(0, remaining).map((asset, idx) => {
        const fileName = asset.fileName || `${prefix}_${Date.now()}_${idx + 1}.jpg`;
        return {
          kind: 'local',
          id: `picked_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          attachment: {
            uri: asset.uri,
            fileName,
            mimeType: asset.mimeType || inferMimeType(fileName, 'image'),
            sizeBytes: asset.fileSize,
          },
        };
      });
      return [...prev, ...additions];
    });
  };

  const pickImageFromLibrary = async () => {
    const remaining = MAX_EVENT_IMAGES - imageEntries.length;
    if (remaining <= 0) {
      showAppAlert({
        title: 'Limit Reached',
        message: `You can attach a maximum of ${MAX_EVENT_IMAGES} images.`,
        tone: 'warning',
      });
      return;
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAppAlert({
        title: 'Permission Needed',
        message: 'Please allow photo library access to pick images.',
        tone: 'warning',
      });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.65,
    });

    if (!result.canceled && result.assets.length > 0) {
      appendPickedAssets(result.assets, 'event_photo');
    }
  };

  const takePhoto = async () => {
    if (imageEntries.length >= MAX_EVENT_IMAGES) {
      showAppAlert({
        title: 'Limit Reached',
        message: `You can attach a maximum of ${MAX_EVENT_IMAGES} images.`,
        tone: 'warning',
      });
      return;
    }

    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showAppAlert({
        title: 'Permission Needed',
        message: 'Please allow camera access to take an event photo.',
        tone: 'warning',
      });
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.65,
    });

    if (!result.canceled && result.assets[0]) {
      appendPickedAssets([result.assets[0]], 'event_camera');
    }
  };

  const removeSelectedImages = () => {
    const count = selectedImageIds.length;
    if (count === 0) return;

    confirmAction(
      'Delete Images',
      `Remove ${count} selected ${count === 1 ? 'image' : 'images'} from this event?`,
      'Delete',
      () => {
        setImageEntries((prev) => prev.filter((item) => !selectedImageIds.includes(item.id)));
        setSelectedImageIds([]);
      }
    );
  };

  const handleRemoveAudio = () => {
    confirmAction(
      'Remove Audio',
      'Remove the attached audio from this event?',
      'Remove',
      () => setNewAudio(null)
    );
  };

  const toggleImageSelection = (entryId: string) => {
    setSelectedImageIds((prev) =>
      prev.includes(entryId) ? prev.filter((id) => id !== entryId) : [...prev, entryId]
    );
  };

  const viewerImages: ViewerImageItem[] = useMemo(
    () =>
      imageEntries.map((entry) =>
        entry.kind === 'remote'
          ? { uri: entry.displayUri, driveUrl: entry.url }
          : { uri: entry.attachment.uri }
      ),
    [imageEntries]
  );

  const handleShareImages = async () => {
    const targets =
      selectedImageIds.length > 0
        ? imageEntries.filter((entry) => selectedImageIds.includes(entry.id))
        : imageEntries;

    if (targets.length === 0) return;

    const remoteUrls = targets
      .filter((entry): entry is Extract<ImageEntry, { kind: 'remote' }> => entry.kind === 'remote')
      .map((entry) => entry.url);

    const localEntries = targets.filter(
      (entry): entry is Extract<ImageEntry, { kind: 'local' }> => entry.kind === 'local'
    );

    if (remoteUrls.length > 0 && localEntries.length === 0) {
      await shareMediaOnWhatsApp({
        kind: 'image',
        program,
        remoteUrl: joinImageUrls(remoteUrls),
        count: remoteUrls.length,
      });
      return;
    }

    if (remoteUrls.length === 0 && localEntries.length > 0) {
      await shareMediaOnWhatsApp({
        kind: 'image',
        program,
        localUris: localEntries.map((e) => e.attachment.uri),
        mimeType: localEntries[0]?.attachment.mimeType || 'image/jpeg',
        count: localEntries.length,
      });
      return;
    }

    // Mix of synced Drive images and newly picked unsaved images
    showAppAlert({
      title: 'Save New Images First',
      message:
        'Some selected images have not been uploaded to Google Drive yet. Save the event first or select only uploaded images to share links.',
      tone: 'warning',
    });
  };

  const pickAudioFile = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'audio/*',
      copyToCacheDirectory: true,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const fileName = asset.name || `event_audio_${Date.now()}.m4a`;
      setNewAudio({
        uri: asset.uri,
        fileName,
        mimeType: asset.mimeType || inferMimeType(fileName, 'audio'),
        sizeBytes: asset.size,
      });
    }
  };

  const toggleRecording = async () => {
    if (recorderState.isRecording) {
      await audioRecorder.stop();
      if (audioRecorder.uri) {
        const fileName = `recording_${Date.now()}.m4a`;
        setNewAudio({
          uri: audioRecorder.uri,
          fileName,
          mimeType: 'audio/mp4',
        });
      }
      return;
    }

    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      showAppAlert({
        title: 'Permission Needed',
        message: 'Microphone access is required to record audio.',
        tone: 'warning',
      });
      return;
    }

    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
    });
    await audioRecorder.prepareToRecordAsync();
    audioRecorder.record();
  };

  const handleOpenYouTube = async () => {
    if (!youtubeVideoId) return;
    setIsPlayingYoutube(false);
    const target = getYouTubeWatchUrl(youtubeVideoId);
    try {
      await Linking.openURL(target);
    } catch {
      await WebBrowser.openBrowserAsync(target);
    }
  };

  const handleSave = async () => {
    if (!program.trim()) {
      showAppAlert({
        title: 'Program Required',
        message: 'Please enter a program or event name.',
        tone: 'warning',
      });
      return;
    }

    if (recorderState.isRecording) {
      showAppAlert({
        title: 'Recording Active',
        message: 'Please stop the audio recording before saving.',
        tone: 'warning',
      });
      return;
    }

    if (isYoutubeInvalid) {
      showAppAlert({
        title: 'Invalid YouTube URL',
        message:
          'Please paste a valid YouTube link (e.g. https://youtu.be/... or https://www.youtube.com/watch?v=...) or clear the field.',
        tone: 'warning',
      });
      return;
    }

    const keptImageUrls = imageEntries
      .filter((entry): entry is Extract<ImageEntry, { kind: 'remote' }> => entry.kind === 'remote')
      .map((entry) => entry.url);

    const newLocalImages = imageEntries
      .filter(
        (entry): entry is Extract<ImageEntry, { kind: 'local' }> =>
          entry.kind === 'local' && !entry.isExistingPending
      )
      .map((entry) => entry.attachment);

    const keptLocalImageUris = imageEntries
      .filter(
        (entry): entry is Extract<ImageEntry, { kind: 'local' }> =>
          entry.kind === 'local' && Boolean(entry.isExistingPending)
      )
      .map((entry) => entry.attachment.uri);

    const payload = {
      program: program.trim(),
      category: category ?? ('' as const),
      firstPosition: category === 'game' ? firstPosition.trim() : '',
      secondPosition: category === 'game' ? secondPosition.trim() : '',
      completed,
      time: time.trim(),
      participants: participants.trim(),
      youtubeUrl: youtubeUrl.trim(),
      images: existingEvent
        ? newLocalImages
        : imageEntries
            .filter((entry): entry is Extract<ImageEntry, { kind: 'local' }> => entry.kind === 'local')
            .map((entry) => entry.attachment),
      keptImageUrls,
      keptLocalImageUris,
      audio: newAudio,
    };

    const result = existingEvent
      ? await updateEvent(existingEvent, payload)
      : await addEvent(payload);

    if (!result.synced && result.error) {
      showAppAlert({
        title: 'Saved Locally',
        message: result.error,
        tone: 'info',
        buttons: [{ text: 'OK', onPress: () => router.back() }],
      });
      return;
    }

    router.back();
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 56 : 0}
    >
      <Stack.Screen
        options={{
          title: isEditing ? 'Event Details' : 'New Event',
        }}
      />

      <ScrollView
        ref={scrollViewRef}
        onScroll={(e) => {
          scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 48 + (Platform.OS === 'android' && keyboardHeight > 0 ? keyboardHeight + 48 : 0) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View ref={scrollContentRef} collapsable={false} style={styles.scrollInner}>
        {/* 1. Program, Time Slot & Participants */}
        <View style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={[styles.label, { color: palette.text }]}>Program *</Text>
          <TextInput
            ref={(node) => {
              fieldRefs.current.program = node;
            }}
            value={program}
            onChangeText={setProgram}
            onFocus={() => handleFieldFocus('program')}
            onBlur={() => handleFieldBlur('program')}
            placeholder="e.g. Annual Tech Keynote"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: palette.inputBg,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />

          <View style={styles.categoryHeader}>
            <Text style={[styles.label, { color: palette.text }]}>Category</Text>
            <Text style={[styles.hint, { color: palette.textMuted }]}>Optional</Text>
          </View>
          <View style={styles.categoryRow}>
            {EVENT_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              const accentColor = isDark ? cat.darkColor : cat.color;
              const softBg = isDark ? cat.darkBg : cat.bg;

              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setCategory((prev) => (prev === cat.id ? undefined : cat.id))}
                  style={[
                    styles.categoryChip,
                    {
                      backgroundColor: active ? softBg : palette.inputBg,
                      borderColor: active ? accentColor : palette.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={cat.icon}
                    size={16}
                    color={active ? accentColor : palette.textSecondary}
                  />
                  <Text
                    style={[
                      styles.categoryChipText,
                      { color: active ? accentColor : palette.textSecondary },
                    ]}
                  >
                    {cat.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: palette.text }]}>Status</Text>
          <View style={styles.categoryRow}>
            <Pressable
              onPress={() => setCompleted(false)}
              style={[
                styles.categoryChip,
                {
                  backgroundColor: !completed ? palette.primarySoft : palette.inputBg,
                  borderColor: !completed ? palette.primary : palette.border,
                },
              ]}
            >
              <Ionicons
                name="ellipse-outline"
                size={16}
                color={!completed ? palette.primary : palette.textSecondary}
              />
              <Text
                style={[
                  styles.categoryChipText,
                  { color: !completed ? palette.primary : palette.textSecondary },
                ]}
              >
                Upcoming
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setCompleted(true)}
              style={[
                styles.categoryChip,
                {
                  backgroundColor: completed ? palette.successSoft : palette.inputBg,
                  borderColor: completed ? palette.success : palette.border,
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={16}
                color={completed ? palette.success : palette.textSecondary}
              />
              <Text
                style={[
                  styles.categoryChipText,
                  { color: completed ? palette.success : palette.textSecondary },
                ]}
              >
                Completed
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.label, { color: palette.text }]}>Time Slot</Text>
          <View style={styles.timeRow}>
            <View
              style={[
                styles.timePickerBtn,
                {
                  backgroundColor: palette.inputBg,
                  borderColor: palette.border,
                },
              ]}
            >
              <Pressable
                onPress={() => setTimePickerOpen(true)}
                style={styles.timePickerMain}
              >
                <Ionicons name="time-outline" size={18} color={palette.primary} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.timePickerText,
                    { color: time ? palette.text : palette.textMuted },
                  ]}
                >
                  {time || 'Select time (optional)'}
                </Text>
              </Pressable>

              {time ? (
                <Pressable
                  onPress={() => setTime('')}
                  hitSlop={8}
                  accessibilityLabel="Clear time"
                >
                  <Ionicons name="close-circle" size={18} color={palette.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => setTime(formatMinutesToTime(getCurrentRoundedMinutes(5)))}
              style={[styles.nowQuickBtn, { backgroundColor: palette.primarySoft }]}
            >
              <Text style={[styles.nowQuickText, { color: palette.primary }]}>Now</Text>
            </Pressable>
          </View>

          <Text style={[styles.label, { color: palette.text }]}>Participants</Text>
          <TextInput
            ref={(node) => {
              fieldRefs.current.participants = node;
            }}
            value={participants}
            onChangeText={setParticipants}
            onFocus={() => handleFieldFocus('participants')}
            onBlur={() => handleFieldBlur('participants')}
            onContentSizeChange={() => {
              if (focusedFieldKeyRef.current === 'participants' && keyboardHeightRef.current > 0) {
                ensureFieldAboveKeyboard('participants', keyboardHeightRef.current);
              }
            }}
            placeholder="e.g. Alice, Bob, Charlie"
            placeholderTextColor={palette.textMuted}
            multiline
            style={[
              styles.input,
              styles.multiline,
              {
                backgroundColor: palette.inputBg,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />

          {category === 'game' ? (
            <View style={styles.positionsGroup}>
              <View style={styles.categoryHeader}>
                <Text style={[styles.label, { color: palette.text }]}>Winners / Positions</Text>
                <Text style={[styles.hint, { color: palette.textMuted }]}>Optional</Text>
              </View>

              <View
                ref={(node) => {
                  fieldRefs.current.firstPosition = node;
                }}
                style={[
                  styles.positionInputWrap,
                  { backgroundColor: palette.inputBg, borderColor: palette.border },
                ]}
              >
                <View style={[styles.positionTag, { backgroundColor: palette.warningSoft }]}>
                  <Ionicons name="trophy" size={13} color={palette.warning} />
                  <Text style={[styles.positionTagText, { color: palette.warning }]}>1st</Text>
                </View>
                <TextInput
                  value={firstPosition}
                  onChangeText={setFirstPosition}
                  onFocus={() => handleFieldFocus('firstPosition')}
                  onBlur={() => handleFieldBlur('firstPosition')}
                  placeholder="First position winner"
                  placeholderTextColor={palette.textMuted}
                  style={[styles.positionInput, { color: palette.text }]}
                />
                {firstPosition.length > 0 ? (
                  <Pressable onPress={() => setFirstPosition('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color={palette.textMuted} />
                  </Pressable>
                ) : null}
              </View>

              <View
                ref={(node) => {
                  fieldRefs.current.secondPosition = node;
                }}
                style={[
                  styles.positionInputWrap,
                  { backgroundColor: palette.inputBg, borderColor: palette.border },
                ]}
              >
                <View style={[styles.positionTag, { backgroundColor: palette.cardElevated }]}>
                  <Ionicons name="ribbon" size={13} color={palette.textSecondary} />
                  <Text style={[styles.positionTagText, { color: palette.textSecondary }]}>2nd</Text>
                </View>
                <TextInput
                  value={secondPosition}
                  onChangeText={setSecondPosition}
                  onFocus={() => handleFieldFocus('secondPosition')}
                  onBlur={() => handleFieldBlur('secondPosition')}
                  placeholder="Second position runner-up"
                  placeholderTextColor={palette.textMuted}
                  style={[styles.positionInput, { color: palette.text }]}
                />
                {secondPosition.length > 0 ? (
                  <Pressable onPress={() => setSecondPosition('')} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color={palette.textMuted} />
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>

        {/* 2. Audio Attachment */}
        <View style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Audio Attachment</Text>
            {currentAudioPreviewUri ? (
              <Pressable
                onPress={() =>
                  void shareMediaOnWhatsApp({
                    kind: 'audio',
                    program,
                    remoteUrl: newAudio === undefined ? existingEvent?.audioUrl : undefined,
                    localUri: currentAudioPreviewUri,
                    mimeType: newAudio?.mimeType || 'audio/mp4',
                  })
                }
                style={styles.whatsappPill}
                accessibilityLabel="Share audio on WhatsApp"
              >
                <Ionicons name="logo-whatsapp" size={14} color="#15803D" />
                <Text style={styles.whatsappPillText}>Share</Text>
              </Pressable>
            ) : (
              <Text style={[styles.hint, { color: palette.textMuted }]}>Uploads to Google Drive</Text>
            )}
          </View>

          {currentAudioPreviewUri ? (
            <View style={styles.audioPreviewRow}>
              <View style={styles.flex}>
                <AudioPlayerBar
                  sourceUri={currentAudioPreviewUri}
                  driveShareUrl={newAudio === undefined ? existingEvent?.audioUrl : undefined}
                  label={newAudio?.fileName || program.trim() || 'Attached Audio'}
                />
              </View>
              <Pressable
                onPress={handleRemoveAudio}
                style={[styles.removeAudioBtn, { backgroundColor: palette.dangerSoft }]}
                accessibilityLabel="Remove audio"
              >
                <Ionicons name="trash-outline" size={18} color={palette.danger} />
              </Pressable>
            </View>
          ) : (
            <View style={styles.buttonRow}>
              <Pressable
                onPress={() => void toggleRecording()}
                style={[
                  styles.mediaBtn,
                  {
                    backgroundColor: recorderState.isRecording
                      ? palette.dangerSoft
                      : palette.primarySoft,
                  },
                ]}
              >
                <Ionicons
                  name={recorderState.isRecording ? 'stop-circle-outline' : 'mic-outline'}
                  size={18}
                  color={recorderState.isRecording ? palette.danger : palette.primary}
                />
                <Text
                  style={[
                    styles.mediaBtnText,
                    { color: recorderState.isRecording ? palette.danger : palette.primary },
                  ]}
                >
                  {recorderState.isRecording
                    ? `Stop (${formatDurationMs(recorderState.durationMillis)})`
                    : 'Record Audio'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void pickAudioFile()}
                style={[styles.mediaBtn, { backgroundColor: palette.primarySoft }]}
              >
                <Ionicons name="musical-notes-outline" size={18} color={palette.primary} />
                <Text style={[styles.mediaBtnText, { color: palette.primary }]}>Pick File</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* 3. YouTube Video URL */}
        <View
          style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}
        >
          <View style={styles.sectionHeader}>
            <View style={styles.titleWithIcon}>
              <Ionicons name="logo-youtube" size={18} color="#EF4444" />
              <Text style={[styles.sectionTitle, { color: palette.text }]}>YouTube Video</Text>
            </View>
            {youtubeVideoId ? (
              <Pressable
                onPress={() =>
                  void shareMediaOnWhatsApp({
                    kind: 'youtube',
                    program,
                    remoteUrl: getYouTubeWatchUrl(youtubeVideoId),
                  })
                }
                style={styles.whatsappPill}
                accessibilityLabel="Share YouTube video on WhatsApp"
              >
                <Ionicons name="logo-whatsapp" size={14} color="#15803D" />
                <Text style={styles.whatsappPillText}>Share</Text>
              </Pressable>
            ) : (
              <Text style={[styles.hint, { color: palette.textMuted }]}>Optional</Text>
            )}
          </View>

          <View
            ref={(node) => {
              fieldRefs.current.youtube = node;
            }}
            style={[
              styles.urlInputWrap,
              {
                backgroundColor: palette.inputBg,
                borderColor: isYoutubeInvalid ? palette.danger : palette.border,
              },
            ]}
          >
            <TextInput
              value={youtubeUrl}
              onChangeText={(text) => {
                setYoutubeUrl(text);
                setIsPlayingYoutube(false);
              }}
              onFocus={() => handleFieldFocus('youtube')}
              onBlur={() => handleFieldBlur('youtube')}
              placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
              placeholderTextColor={palette.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[styles.urlInput, { color: palette.text }]}
            />
            {hasYoutubeInput ? (
              <Pressable
                onPress={() => {
                  setYoutubeUrl('');
                  setIsPlayingYoutube(false);
                }}
                style={styles.clearBtn}
              >
                <Ionicons name="close-circle" size={18} color={palette.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {isYoutubeInvalid ? (
            <Text style={[styles.errorText, { color: palette.danger }]}>
              Enter a valid YouTube video URL.
            </Text>
          ) : null}

          {youtubeVideoId ? (
            isPlayingYoutube ? (
              <View style={styles.youtubePlayerBox}>
                <View style={styles.youtubeWebViewWrap}>
                  {Platform.OS === 'web' ? (
                    <iframe
                      src={getYouTubeEmbedUrl(youtubeVideoId)}
                      style={{ width: '100%', height: '100%', border: 0 }}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      title="Event YouTube video"
                    />
                  ) : (
                    <WebView
                      source={{
                        html: getYouTubeEmbedHtml(youtubeVideoId),
                        baseUrl: YOUTUBE_EMBED_ORIGIN,
                      }}
                      style={styles.youtubeWebView}
                      originWhitelist={['*']}
                      javaScriptEnabled
                      domStorageEnabled
                      allowsFullscreenVideo
                      allowsInlineMediaPlayback
                      mediaPlaybackRequiresUserAction={false}
                      setSupportMultipleWindows={false}
                    />
                  )}
                </View>

                <View style={styles.youtubePlayerActions}>
                  <Pressable
                    onPress={() => setIsPlayingYoutube(false)}
                    style={[styles.youtubeActionBtn, { backgroundColor: palette.cardElevated }]}
                  >
                    <Ionicons name="close-circle-outline" size={15} color={palette.textSecondary} />
                    <Text style={[styles.youtubeActionText, { color: palette.textSecondary }]}>
                      Close Player
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleOpenYouTube()}
                    style={[styles.youtubeActionBtn, { backgroundColor: palette.primarySoft }]}
                  >
                    <Ionicons name="open-outline" size={15} color={palette.primary} />
                    <Text style={[styles.youtubeActionText, { color: palette.primary }]}>
                      Open in YouTube
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                onPress={() => setIsPlayingYoutube(true)}
                style={styles.youtubePreviewWrap}
              >
                <Image
                  source={{ uri: getYouTubeThumbnailUrl(youtubeVideoId) }}
                  style={styles.youtubeThumb}
                  resizeMode="cover"
                />
                <View style={styles.youtubeOverlay}>
                  <View style={styles.youtubePlayCircle}>
                    <Ionicons name="play" size={26} color="#FFFFFF" />
                  </View>
                </View>
                <View style={styles.youtubeFooterPill}>
                  <Ionicons name="play-circle-outline" size={13} color="#FFFFFF" />
                  <Text style={styles.youtubeFooterText}>Play in App</Text>
                </View>
              </Pressable>
            )
          ) : null}
        </View>

        {/* 4. Image Attachment (Up to 5) */}
        <View style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.sectionHeader}>
            <View style={styles.titleWithIcon}>
              <Text style={[styles.sectionTitle, { color: palette.text }]}>Images</Text>
              <View style={[styles.countBadge, { backgroundColor: palette.cardElevated }]}>
                <Text style={[styles.countBadgeText, { color: palette.textSecondary }]}>
                  {imageEntries.length} / {MAX_EVENT_IMAGES}
                </Text>
              </View>
            </View>
            {imageEntries.length > 0 ? (
              <View style={styles.headerPillsRow}>
                {selectedImageIds.length > 0 ? (
                  <Pressable
                    onPress={removeSelectedImages}
                    style={[styles.deletePill, { backgroundColor: palette.dangerSoft }]}
                    accessibilityLabel={`Delete ${selectedImageIds.length} selected images`}
                  >
                    <Ionicons name="trash-outline" size={14} color={palette.danger} />
                    <Text style={[styles.deletePillText, { color: palette.danger }]}>
                      Delete ({selectedImageIds.length})
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() => void handleShareImages()}
                  style={styles.whatsappPill}
                  accessibilityLabel={
                    selectedImageIds.length > 0
                      ? `Share ${selectedImageIds.length} selected images on WhatsApp`
                      : 'Share all images on WhatsApp'
                  }
                >
                  <Ionicons name="logo-whatsapp" size={14} color="#15803D" />
                  <Text style={styles.whatsappPillText}>
                    {selectedImageIds.length > 0
                      ? `Share (${selectedImageIds.length})`
                      : 'Share All'}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <Text style={[styles.hint, { color: palette.textMuted }]}>Max 5 • Drive</Text>
            )}
          </View>

          <View style={styles.buttonRow}>
            <Pressable
              onPress={() => void pickImageFromLibrary()}
              disabled={imageEntries.length >= MAX_EVENT_IMAGES}
              style={[
                styles.mediaBtn,
                {
                  backgroundColor: palette.primarySoft,
                  opacity: imageEntries.length >= MAX_EVENT_IMAGES ? 0.45 : 1,
                },
              ]}
            >
              <Ionicons name="images-outline" size={18} color={palette.primary} />
              <Text style={[styles.mediaBtnText, { color: palette.primary }]}>Gallery</Text>
            </Pressable>

            <Pressable
              onPress={() => void takePhoto()}
              disabled={imageEntries.length >= MAX_EVENT_IMAGES}
              style={[
                styles.mediaBtn,
                {
                  backgroundColor: palette.primarySoft,
                  opacity: imageEntries.length >= MAX_EVENT_IMAGES ? 0.45 : 1,
                },
              ]}
            >
              <Ionicons name="camera-outline" size={18} color={palette.primary} />
              <Text style={[styles.mediaBtnText, { color: palette.primary }]}>Camera</Text>
            </Pressable>
          </View>

          {imageEntries.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.imageCarousel}
            >
              {imageEntries.map((entry, idx) => {
                const uri = entry.kind === 'remote' ? entry.displayUri : entry.attachment.uri;
                const driveUrl = entry.kind === 'remote' ? entry.url : undefined;
                const isSelectionMode = selectedImageIds.length > 0;
                const isSelected = selectedImageIds.includes(entry.id);

                return (
                  <View
                    key={entry.id}
                    style={[
                      styles.thumbCard,
                      isSelected && styles.thumbCardSelected,
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        if (isSelectionMode) {
                          toggleImageSelection(entry.id);
                        } else {
                          setViewerIndex(idx);
                        }
                      }}
                      onLongPress={() => {
                        if (!isSelectionMode) {
                          setSelectedImageIds([entry.id]);
                        } else {
                          toggleImageSelection(entry.id);
                        }
                      }}
                      delayLongPress={260}
                      style={styles.thumbPress}
                    >
                      <Image source={{ uri }} style={styles.thumbImage} resizeMode="cover" />
                    </Pressable>

                    {isSelectionMode ? (
                      <Pressable
                        onPress={() => toggleImageSelection(entry.id)}
                        style={[
                          styles.selectBadge,
                          isSelected
                            ? styles.selectBadgeActive
                            : styles.selectBadgeInactive,
                        ]}
                        accessibilityLabel={isSelected ? 'Deselect image' : 'Select image'}
                      >
                        {isSelected ? (
                          <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                        ) : null}
                      </Pressable>
                    ) : null}

                    {driveUrl ? (
                      <Pressable
                        onPress={() => WebBrowser.openBrowserAsync(driveUrl)}
                        style={styles.thumbDrivePill}
                        accessibilityLabel="Open image in Drive"
                      >
                        <Ionicons name="open-outline" size={12} color="#FFFFFF" />
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          ) : null}
        </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.stickyFooter,
          {
            backgroundColor: palette.card,
            borderTopColor: palette.border,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <Pressable
          onPress={() => void handleSave()}
          disabled={isSaving}
          style={[
            styles.saveBtn,
            { backgroundColor: palette.primary, opacity: isSaving ? 0.75 : 1 },
          ]}
        >
          {isSaving ? (
            <>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text style={styles.saveBtnText}>Uploading to Drive & Syncing Sheet...</Text>
            </>
          ) : (
            <>
              <Ionicons name="cloud-upload-outline" size={20} color="#FFFFFF" />
              <Text style={styles.saveBtnText}>
                {isEditing ? 'Update Event & Sync' : 'Save Event to Sheet'}
              </Text>
            </>
          )}
        </Pressable>
      </View>

      <TimePickerModal
        visible={timePickerOpen}
        initialMinutes={selectedMinutes}
        canClear={Boolean(time)}
        onCancel={() => setTimePickerOpen(false)}
        onClear={() => {
          setTime('');
          setTimePickerOpen(false);
        }}
        onConfirm={(_minutes, formattedTime) => {
          setTime(formattedTime);
          setTimePickerOpen(false);
        }}
      />

      <ZoomableImageModal
        visible={viewerIndex !== null}
        images={viewerImages}
        initialIndex={viewerIndex ?? 0}
        onClose={() => setViewerIndex(null)}
        onOpenDrive={(url) => void WebBrowser.openBrowserAsync(url)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  scrollInner: {
    gap: 14,
  },
  section: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  hint: {
    fontSize: 12,
  },
  whatsappPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  whatsappPillText: {
    color: '#15803D',
    fontSize: 12,
    fontWeight: '700',
  },
  headerPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deletePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  deletePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  urlInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingLeft: 12,
    paddingRight: 8,
  },
  urlInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 14,
  },
  clearBtn: {
    padding: 4,
  },
  positionsGroup: {
    gap: 8,
    marginTop: 2,
  },
  positionInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    gap: 10,
  },
  positionTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  positionTagText: {
    fontSize: 12,
    fontWeight: '800',
  },
  positionInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 14,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  youtubePreviewWrap: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 2,
  },
  youtubeThumb: {
    width: '100%',
    height: 185,
  },
  youtubeOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  youtubePlayCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(239, 68, 68, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 3,
  },
  youtubeFooterPill: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  youtubeFooterText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  youtubePlayerBox: {
    gap: 8,
    marginTop: 2,
  },
  youtubeWebViewWrap: {
    width: '100%',
    height: 210,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  youtubeWebView: {
    flex: 1,
    backgroundColor: '#000000',
  },
  youtubePlayerActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  youtubeActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
  },
  youtubeActionText: {
    fontSize: 12,
    fontWeight: '600',
  },
  multiline: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timePickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
  },
  timePickerMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timePickerText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  nowQuickBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  nowQuickText: {
    fontSize: 13,
    fontWeight: '700',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  mediaBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
  },
  mediaBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  imageCarousel: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
    paddingRight: 4,
  },
  thumbCard: {
    position: 'relative',
    width: 118,
    height: 118,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbCardSelected: {
    borderColor: '#16A34A',
  },
  thumbPress: {
    width: '100%',
    height: '100%',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  selectBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  selectBadgeActive: {
    backgroundColor: '#16A34A',
    borderColor: '#FFFFFF',
  },
  selectBadgeInactive: {
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    borderColor: '#FFFFFF',
  },
  thumbDrivePill: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  removeAudioBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 14,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});

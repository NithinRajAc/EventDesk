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
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

import { AudioPlayerBar } from '@/components/AudioPlayerBar';
import { TimePickerModal } from '@/components/TimePickerModal';
import { ZoomableImageModal } from '@/components/ZoomableImageModal';
import { useEvents } from '@/context/EventContext';
import { usePalette } from '@/theme/palette';
import { MediaAttachment } from '@/types/event';
import { getDisplayImageUrl, inferMimeType } from '@/utils/driveMedia';
import { shareMediaOnWhatsApp } from '@/utils/whatsappShare';
import {
  displayTimeOnly,
  formatMinutesToTime,
  getCurrentRoundedMinutes,
  getNearbyTimeSuggestions,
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

function formatDurationMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function EventFormScreen() {
  const palette = usePalette();
  const { eventId } = useLocalSearchParams<{ eventId?: string }>();
  const { events, isSaving, addEvent, updateEvent } = useEvents();

  const existingEvent = useMemo(
    () => (eventId ? events.find((e) => e.id === eventId) : undefined),
    [eventId, events]
  );

  const isEditing = Boolean(existingEvent);

  const [program, setProgram] = useState('');
  const [time, setTime] = useState('');
  const [participants, setParticipants] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [isPlayingYoutube, setIsPlayingYoutube] = useState(false);
  const [imageViewerOpen, setImageViewerOpen] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [newImage, setNewImage] = useState<MediaAttachment | null | undefined>(undefined);
  const [newAudio, setNewAudio] = useState<MediaAttachment | null | undefined>(undefined);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder, 300);

  useEffect(() => {
    if (existingEvent) {
      setProgram(existingEvent.program);
      setTime(displayTimeOnly(existingEvent.time));
      setParticipants(existingEvent.participants);
      setYoutubeUrl(existingEvent.youtubeUrl ?? '');
    }
  }, [existingEvent]);

  const selectedMinutes = useMemo(() => {
    return parseTimeToMinutes(time) ?? getCurrentRoundedMinutes(5);
  }, [time]);

  const nearbySchedule = useMemo(() => {
    return getNearbyTimeSuggestions(selectedMinutes, events, existingEvent?.id);
  }, [selectedMinutes, events, existingEvent?.id]);

  const youtubeVideoId = useMemo(() => extractYouTubeId(youtubeUrl), [youtubeUrl]);
  const hasYoutubeInput = youtubeUrl.trim().length > 0;
  const isYoutubeInvalid = hasYoutubeInput && !youtubeVideoId;

  const currentImagePreviewUri =
    newImage === null
      ? undefined
      : newImage?.uri ||
        existingEvent?.localImageUri ||
        getDisplayImageUrl(existingEvent?.imageUrl);

  const currentAudioPreviewUri =
    newAudio === null
      ? undefined
      : newAudio?.uri || existingEvent?.localAudioUri || existingEvent?.audioUrl;

  const pickImageFromLibrary = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Needed', 'Please allow photo library access to pick an image.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const fileName = asset.fileName || `event_photo_${Date.now()}.jpg`;
      setNewImage({
        uri: asset.uri,
        fileName,
        mimeType: asset.mimeType || inferMimeType(fileName, 'image'),
        sizeBytes: asset.fileSize,
      });
    }
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Needed', 'Please allow camera access to take an event photo.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      const fileName = asset.fileName || `event_camera_${Date.now()}.jpg`;
      setNewImage({
        uri: asset.uri,
        fileName,
        mimeType: asset.mimeType || inferMimeType(fileName, 'image'),
        sizeBytes: asset.fileSize,
      });
    }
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
      Alert.alert('Permission Needed', 'Microphone access is required to record audio.');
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
      Alert.alert('Program Required', 'Please enter a program or event name.');
      return;
    }

    if (recorderState.isRecording) {
      Alert.alert('Recording Active', 'Please stop the audio recording before saving.');
      return;
    }

    if (isYoutubeInvalid) {
      Alert.alert(
        'Invalid YouTube URL',
        'Please paste a valid YouTube link (e.g. https://youtu.be/... or https://www.youtube.com/watch?v=...) or clear the field.'
      );
      return;
    }

    const payload = {
      program: program.trim(),
      time: time.trim(),
      participants: participants.trim(),
      youtubeUrl: youtubeUrl.trim(),
      image: newImage,
      audio: newAudio,
    };

    const result = existingEvent
      ? await updateEvent(existingEvent, payload)
      : await addEvent(payload);

    if (!result.synced && result.error) {
      Alert.alert('Saved Locally', result.error, [
        { text: 'OK', onPress: () => router.back() },
      ]);
      return;
    }

    router.back();
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: palette.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Stack.Screen
        options={{
          title: isEditing ? 'Event Details' : 'New Event',
        }}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* 1. Program, Time Slot & Participants */}
        <View style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={[styles.label, { color: palette.text }]}>Program *</Text>
          <TextInput
            value={program}
            onChangeText={setProgram}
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

          <Text style={[styles.label, { color: palette.text }]}>Time Slot</Text>
          <View style={styles.timeRow}>
            <Pressable
              onPress={() => setTimePickerOpen(true)}
              style={[
                styles.timePickerBtn,
                {
                  backgroundColor: palette.inputBg,
                  borderColor: palette.border,
                },
              ]}
            >
              <Ionicons name="time-outline" size={18} color={palette.primary} />
              <Text
                style={[
                  styles.timePickerText,
                  { color: time ? palette.text : palette.textMuted },
                ]}
              >
                {time || 'Tap to pick time (e.g. 10:30 AM)'}
              </Text>
              <Ionicons name="chevron-down" size={16} color={palette.textMuted} />
            </Pressable>

            <Pressable
              onPress={() => setTime(formatMinutesToTime(getCurrentRoundedMinutes(5)))}
              style={[styles.nowQuickBtn, { backgroundColor: palette.primarySoft }]}
            >
              <Text style={[styles.nowQuickText, { color: palette.primary }]}>Now</Text>
            </Pressable>
          </View>

          {(nearbySchedule.above ||
            nearbySchedule.below ||
            nearbySchedule.atSameTime.length > 0) && (
            <View
              style={[
                styles.nearbyCard,
                { backgroundColor: palette.cardElevated, borderColor: palette.border },
              ]}
            >
              {nearbySchedule.above ? (
                <View style={styles.nearbyRow}>
                  <Ionicons name="arrow-up-circle-outline" size={14} color={palette.primary} />
                  <Text style={[styles.nearbyText, { color: palette.textSecondary }]} numberOfLines={1}>
                    Above: <Text style={styles.nearbyBold}>{nearbySchedule.above.event.program}</Text> •{' '}
                    {nearbySchedule.above.formattedTime}
                  </Text>
                </View>
              ) : null}

              {nearbySchedule.atSameTime.length > 0 ? (
                <View style={styles.nearbyRow}>
                  <Ionicons name="alert-circle-outline" size={14} color={palette.warning} />
                  <Text style={[styles.nearbyText, { color: palette.warning }]} numberOfLines={1}>
                    Same slot as {nearbySchedule.atSameTime.map((e) => e.program).join(', ')}
                  </Text>
                </View>
              ) : null}

              {nearbySchedule.below ? (
                <View style={styles.nearbyRow}>
                  <Ionicons name="arrow-down-circle-outline" size={14} color={palette.primary} />
                  <Text style={[styles.nearbyText, { color: palette.textSecondary }]} numberOfLines={1}>
                    Below: <Text style={styles.nearbyBold}>{nearbySchedule.below.event.program}</Text> •{' '}
                    {nearbySchedule.below.formattedTime}
                  </Text>
                </View>
              ) : null}
            </View>
          )}

          {nearbySchedule.suggestions.length > 0 ? (
            <View style={styles.suggestionsWrap}>
              <Text style={[styles.suggestionsTitle, { color: palette.textMuted }]}>
                Suggested times near existing events
              </Text>
              <View style={styles.presetsRow}>
                {nearbySchedule.suggestions.map((suggestion) => {
                  const selected = time === suggestion.time;
                  return (
                    <Pressable
                      key={`${suggestion.minutes}-${suggestion.time}`}
                      onPress={() => setTime(suggestion.time)}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: selected ? palette.primary : palette.cardElevated,
                          borderColor: selected ? palette.primary : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetTime,
                          { color: selected ? palette.primaryText : palette.primary },
                        ]}
                      >
                        {suggestion.time}
                      </Text>
                      <Text
                        style={[
                          styles.presetHint,
                          { color: selected ? palette.primaryText : palette.textSecondary },
                        ]}
                      >
                        {suggestion.hint}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <Text style={[styles.label, { color: palette.text }]}>Participants</Text>
          <TextInput
            value={participants}
            onChangeText={setParticipants}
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
                  label={newAudio?.fileName || 'Attached Audio'}
                />
              </View>
              <Pressable
                onPress={() => setNewAudio(null)}
                style={[styles.removeAudioBtn, { backgroundColor: palette.dangerSoft }]}
              >
                <Ionicons name="trash-outline" size={18} color={palette.danger} />
              </Pressable>
            </View>
          ) : null}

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
        </View>

        {/* 3. YouTube Video URL */}
        <View style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}>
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

        {/* 4. Image Attachment */}
        <View style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Image Attachment</Text>
            {currentImagePreviewUri ? (
              <Pressable
                onPress={() =>
                  void shareMediaOnWhatsApp({
                    kind: 'image',
                    program,
                    remoteUrl: newImage === undefined ? existingEvent?.imageUrl : undefined,
                    localUri: currentImagePreviewUri,
                    mimeType: newImage?.mimeType || 'image/jpeg',
                  })
                }
                style={styles.whatsappPill}
                accessibilityLabel="Share image on WhatsApp"
              >
                <Ionicons name="logo-whatsapp" size={14} color="#15803D" />
                <Text style={styles.whatsappPillText}>Share</Text>
              </Pressable>
            ) : (
              <Text style={[styles.hint, { color: palette.textMuted }]}>Uploads to Google Drive</Text>
            )}
          </View>

          <View style={styles.buttonRow}>
            <Pressable
              onPress={() => void pickImageFromLibrary()}
              style={[styles.mediaBtn, { backgroundColor: palette.primarySoft }]}
            >
              <Ionicons name="images-outline" size={18} color={palette.primary} />
              <Text style={[styles.mediaBtnText, { color: palette.primary }]}>Gallery</Text>
            </Pressable>

            <Pressable
              onPress={() => void takePhoto()}
              style={[styles.mediaBtn, { backgroundColor: palette.primarySoft }]}
            >
              <Ionicons name="camera-outline" size={18} color={palette.primary} />
              <Text style={[styles.mediaBtnText, { color: palette.primary }]}>Camera</Text>
            </Pressable>
          </View>

          {currentImagePreviewUri ? (
            <View style={styles.previewWrap}>
              <Pressable onPress={() => setImageViewerOpen(true)}>
                <Image source={{ uri: currentImagePreviewUri }} style={styles.previewImage} />
              </Pressable>
              {newImage === undefined && existingEvent?.imageUrl ? (
                <Pressable
                  onPress={() => WebBrowser.openBrowserAsync(existingEvent.imageUrl!)}
                  style={styles.drivePill}
                >
                  <Ionicons name="open-outline" size={13} color="#FFFFFF" />
                  <Text style={styles.drivePillText}>Open in Drive</Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => setNewImage(null)}
                style={[styles.removeBadge, { backgroundColor: palette.danger }]}
              >
                <Ionicons name="close" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : null}
        </View>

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
      </ScrollView>

      <TimePickerModal
        visible={timePickerOpen}
        initialMinutes={selectedMinutes}
        onCancel={() => setTimePickerOpen(false)}
        onConfirm={(_minutes, formattedTime) => {
          setTime(formattedTime);
          setTimePickerOpen(false);
        }}
      />

      <ZoomableImageModal
        visible={imageViewerOpen}
        imageUri={currentImagePreviewUri}
        driveUrl={newImage === undefined ? existingEvent?.imageUrl : undefined}
        onClose={() => setImageViewerOpen(false)}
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
    gap: 14,
    paddingBottom: 40,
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
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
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
  nearbyCard: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
  },
  nearbyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nearbyText: {
    flex: 1,
    fontSize: 12,
  },
  nearbyBold: {
    fontWeight: '700',
  },
  suggestionsWrap: {
    gap: 6,
  },
  suggestionsTitle: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    gap: 1,
  },
  presetTime: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  presetHint: {
    fontSize: 10,
    fontWeight: '500',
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
  previewWrap: {
    position: 'relative',
    marginTop: 4,
  },
  previewImage: {
    width: '100%',
    height: 190,
    borderRadius: 12,
  },
  drivePill: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  drivePillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  removeBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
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
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 14,
    marginTop: 4,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});

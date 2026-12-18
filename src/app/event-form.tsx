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
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AudioPlayerBar } from '@/components/AudioPlayerBar';
import { useEvents } from '@/context/EventContext';
import { usePalette } from '@/theme/palette';
import { MediaAttachment } from '@/types/event';
import { getDisplayImageUrl, inferMimeType } from '@/utils/driveMedia';

function formatDurationMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function buildQuickTimePresets(): { label: string; value: string }[] {
  const now = new Date();
  const formatDay = (date: Date) =>
    date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  return [
    { label: 'Now', value: `${formatDay(now)} • ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` },
    { label: 'Today 5:00 PM', value: `${formatDay(now)} • 5:00 PM` },
    { label: 'Tomorrow 10:00 AM', value: `${formatDay(tomorrow)} • 10:00 AM` },
  ];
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
  const [newImage, setNewImage] = useState<MediaAttachment | null | undefined>(undefined);
  const [newAudio, setNewAudio] = useState<MediaAttachment | null | undefined>(undefined);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder, 300);

  useEffect(() => {
    if (existingEvent) {
      setProgram(existingEvent.program);
      setTime(existingEvent.time);
      setParticipants(existingEvent.participants);
    }
  }, [existingEvent]);

  const timePresets = useMemo(() => buildQuickTimePresets(), []);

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

  const handleSave = async () => {
    if (!program.trim()) {
      Alert.alert('Program Required', 'Please enter a program or event name.');
      return;
    }

    if (recorderState.isRecording) {
      Alert.alert('Recording Active', 'Please stop the audio recording before saving.');
      return;
    }

    const payload = {
      program: program.trim(),
      time: time.trim(),
      participants: participants.trim(),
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
          title: isEditing ? 'Edit Event' : 'New Event',
        }}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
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

          <Text style={[styles.label, { color: palette.text }]}>Time</Text>
          <TextInput
            value={time}
            onChangeText={setTime}
            placeholder="e.g. Dec 20, 2026 • 4:30 PM"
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

          <View style={styles.presetsRow}>
            {timePresets.map((preset) => (
              <Pressable
                key={preset.label}
                onPress={() => setTime(preset.value)}
                style={[styles.presetChip, { backgroundColor: palette.cardElevated }]}
              >
                <Text style={[styles.presetText, { color: palette.primary }]}>{preset.label}</Text>
              </Pressable>
            ))}
          </View>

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

        <View style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Image Attachment</Text>
            <Text style={[styles.hint, { color: palette.textMuted }]}>Uploads to Google Drive</Text>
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
              <Image source={{ uri: currentImagePreviewUri }} style={styles.previewImage} />
              <Pressable
                onPress={() => setNewImage(null)}
                style={[styles.removeBadge, { backgroundColor: palette.danger }]}
              >
                <Ionicons name="close" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={[styles.section, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Audio Attachment</Text>
            <Text style={[styles.hint, { color: palette.textMuted }]}>Uploads to Google Drive</Text>
          </View>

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

          {currentAudioPreviewUri ? (
            <View style={styles.audioPreviewRow}>
              <View style={styles.flex}>
                <AudioPlayerBar
                  sourceUri={currentAudioPreviewUri}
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  hint: {
    fontSize: 12,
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
  multiline: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  presetText: {
    fontSize: 12,
    fontWeight: '600',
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
    marginTop: 4,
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

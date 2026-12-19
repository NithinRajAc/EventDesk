import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus } from 'react-native';

import { DEFAULT_API_SECRET, DEFAULT_SCRIPT_URL } from '@/config/defaults';
import {
  deleteEventFromSheet,
  fetchEventsFromSheet,
  reorderEventsInSheet,
  saveEventToSheet,
} from '@/services/sheetsApi';
import {
  AppSettings,
  CreateEventInput,
  EncodedMediaPayload,
  EventItem,
  MediaAttachment,
} from '@/types/event';
import {
  joinImageUrls,
  MAX_EVENT_IMAGES,
  parseImageUrls,
  readFileAsBase64,
} from '@/utils/driveMedia';
import { sortEventsByTime } from '@/utils/timeSlot';

const EVENTS_STORAGE_KEY = '@eventmanager/events_v1';
const SETTINGS_STORAGE_KEY = '@eventmanager/settings_v1';

interface EventContextValue {
  events: EventItem[];
  settings: AppSettings;
  isHydrated: boolean;
  isSyncing: boolean;
  isSaving: boolean;
  syncError: string | null;
  pendingCount: number;
  syncEvents: (overrideSettings?: AppSettings) => Promise<{ ok: boolean; count?: number; error?: string }>;
  addEvent: (input: CreateEventInput) => Promise<{ ok: boolean; synced: boolean; error?: string }>;
  updateEvent: (
    existing: EventItem,
    input: CreateEventInput
  ) => Promise<{ ok: boolean; synced: boolean; error?: string }>;
  removeEvent: (event: EventItem) => Promise<{ ok: boolean; error?: string }>;
  toggleEventCompleted: (event: EventItem) => Promise<{ ok: boolean; error?: string }>;
  reorderEvents: (orderedEvents: EventItem[]) => Promise<{ ok: boolean; error?: string }>;
  retryPendingEvent: (event: EventItem) => Promise<{ ok: boolean; error?: string }>;
  updateSettings: (next: Partial<AppSettings>) => Promise<AppSettings>;
}

const EventContext = createContext<EventContextValue | null>(null);

function generateEventId(): string {
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function encodeAttachment(
  attachment?: MediaAttachment | null
): Promise<EncodedMediaPayload | undefined> {
  if (!attachment?.uri) return undefined;
  const base64 = await readFileAsBase64(attachment.uri);
  return {
    base64,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
  };
}

async function encodeImageList(
  attachments: MediaAttachment[]
): Promise<EncodedMediaPayload[]> {
  const limited = attachments.slice(0, MAX_EVENT_IMAGES);
  const encoded = await Promise.all(limited.map((item) => encodeAttachment(item)));
  return encoded.filter((item): item is EncodedMediaPayload => Boolean(item));
}

export function EventProvider({ children }: { children: React.ReactNode }) {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    scriptUrl: DEFAULT_SCRIPT_URL,
    apiSecret: DEFAULT_API_SECRET,
  });
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const eventsRef = useRef(events);
  eventsRef.current = events;

  const persistEvents = useCallback(async (nextEvents: EventItem[], newlyAddedId?: string) => {
    const sorted = sortEventsByTime(nextEvents, newlyAddedId);
    setEvents(sorted);
    try {
      await AsyncStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const persistSettings = useCallback(async (nextSettings: AppSettings) => {
    setSettings(nextSettings);
    try {
      await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(nextSettings));
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const syncEvents = useCallback(
    async (overrideSettings?: AppSettings) => {
      const activeSettings = overrideSettings ?? settingsRef.current;
      const scriptUrl = activeSettings.scriptUrl.trim();
      if (!scriptUrl) {
        return { ok: false, error: 'Google Apps Script Web App URL is not set.' };
      }

      setIsSyncing(true);
      setSyncError(null);
      try {
        const { events: remoteEvents, syncedAt } = await fetchEventsFromSheet(
          scriptUrl,
          activeSettings.apiSecret
        );

        // Keep any locally queued/pending events that aren't in the remote sheet yet
        const remoteIds = new Set(remoteEvents.map((e) => e.id));
        const pendingLocals = eventsRef.current.filter(
          (e) => e.syncStatus !== 'synced' && !remoteIds.has(e.id)
        );

        const merged = [...pendingLocals, ...remoteEvents];
        await persistEvents(merged);
        await persistSettings({ ...activeSettings, lastSyncedAt: syncedAt });

        return { ok: true, count: remoteEvents.length };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to sync with Google Sheet.';
        setSyncError(message);
        return { ok: false, error: message };
      } finally {
        setIsSyncing(false);
      }
    },
    [persistEvents, persistSettings]
  );

  // Hydrate stored events & settings on mount, then auto-sync from Google Sheet
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [rawEvents, rawSettings] = await Promise.all([
          AsyncStorage.getItem(EVENTS_STORAGE_KEY),
          AsyncStorage.getItem(SETTINGS_STORAGE_KEY),
        ]);

        if (!mounted) return;

        if (rawEvents) {
          const parsedEvents = JSON.parse(rawEvents) as EventItem[];
          if (Array.isArray(parsedEvents)) {
            setEvents(sortEventsByTime(parsedEvents));
          }
        }

        let loadedSettings: AppSettings = {
          scriptUrl: DEFAULT_SCRIPT_URL,
          apiSecret: DEFAULT_API_SECRET,
        };
        if (rawSettings) {
          const parsedSettings = JSON.parse(rawSettings) as Partial<AppSettings>;
          loadedSettings = {
            scriptUrl: parsedSettings.scriptUrl?.trim() || DEFAULT_SCRIPT_URL,
            apiSecret: parsedSettings.apiSecret?.trim() || DEFAULT_API_SECRET,
            lastSyncedAt: parsedSettings.lastSyncedAt,
          };
        }
        setSettings(loadedSettings);

        setIsHydrated(true);

        if (loadedSettings.scriptUrl.trim()) {
          await syncEvents(loadedSettings);
        }
      } catch {
        if (mounted) setIsHydrated(true);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [syncEvents]);

  // Re-sync automatically when the user brings the app back to the foreground
  useEffect(() => {
    let lastState: string = AppState.currentState ?? 'active';
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (lastState.match(/inactive|background/) && nextState === 'active') {
        if (settingsRef.current.scriptUrl.trim()) {
          void syncEvents();
        }
      }
      lastState = nextState;
    });

    return () => subscription.remove();
  }, [syncEvents]);

  const updateSettings = useCallback(
    async (next: Partial<AppSettings>) => {
      const merged: AppSettings = {
        ...settingsRef.current,
        ...next,
      };
      await persistSettings(merged);
      return merged;
    },
    [persistSettings]
  );

  const addEvent = useCallback(
    async (input: CreateEventInput) => {
      const id = generateEventId();
      const now = new Date().toISOString();
      const activeSettings = settingsRef.current;
      const newImages = (input.images ?? []).slice(0, MAX_EVENT_IMAGES);
      const localImageUris = newImages.map((img) => img.uri);

      const optimisticEvent: EventItem = {
        id,
        program: input.program.trim(),
        time: input.time.trim(),
        participants: input.participants.trim(),
        category: input.category ?? '',
        firstPosition: input.category === 'game' ? (input.firstPosition ?? '').trim() : '',
        secondPosition: input.category === 'game' ? (input.secondPosition ?? '').trim() : '',
        completed: Boolean(input.completed),
        youtubeUrl: input.youtubeUrl?.trim() || '',
        updatedAt: now,
        syncStatus: 'pending',
        localImageUri: localImageUris[0],
        localImageUris,
        localAudioUri: input.audio?.uri,
      };

      if (!activeSettings.scriptUrl.trim()) {
        await persistEvents([...eventsRef.current, optimisticEvent], id);
        return {
          ok: true,
          synced: false,
          error: 'Saved locally. Add your Google Apps Script URL in Setup to sync to Sheets & Drive.',
        };
      }

      setIsSaving(true);
      setSyncError(null);
      try {
        const [encodedImages, encodedAudio] = await Promise.all([
          encodeImageList(newImages),
          encodeAttachment(input.audio),
        ]);

        const saved = await saveEventToSheet(
          activeSettings.scriptUrl,
          {
            action: 'create',
            id,
            program: optimisticEvent.program,
            time: optimisticEvent.time,
            participants: optimisticEvent.participants,
            category: optimisticEvent.category,
            firstPosition: optimisticEvent.firstPosition,
            secondPosition: optimisticEvent.secondPosition,
            completed: optimisticEvent.completed,
            youtubeUrl: optimisticEvent.youtubeUrl,
            images: encodedImages,
            audio: encodedAudio,
          },
          activeSettings.apiSecret
        );

        await persistEvents([...eventsRef.current, saved], saved.id);
        await persistSettings({ ...activeSettings, lastSyncedAt: new Date().toISOString() });
        return { ok: true, synced: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to sync event.';
        const failedEvent: EventItem = { ...optimisticEvent, syncStatus: 'error' };
        await persistEvents([...eventsRef.current, failedEvent], id);
        setSyncError(message);
        return { ok: true, synced: false, error: message };
      } finally {
        setIsSaving(false);
      }
    },
    [persistEvents, persistSettings]
  );

  const updateEvent = useCallback(
    async (existing: EventItem, input: CreateEventInput) => {
      const activeSettings = settingsRef.current;
      const now = new Date().toISOString();

      const keptImageUrls = parseImageUrls(
        input.keptImageUrls ?? existing.imageUrls ?? existing.imageUrl
      );
      const remainingSlots = Math.max(0, MAX_EVENT_IMAGES - keptImageUrls.length);
      const newImages = (input.images ?? []).slice(0, remainingSlots);
      const keptLocalUris =
        input.keptLocalImageUris ??
        existing.localImageUris ??
        (existing.localImageUri ? [existing.localImageUri] : []);
      const combinedLocalUris = [
        ...keptLocalUris,
        ...newImages.map((img) => img.uri),
      ].slice(0, MAX_EVENT_IMAGES);

      const nextCategory = input.category !== undefined ? input.category : existing.category;
      const updatedLocal: EventItem = {
        ...existing,
        program: input.program.trim(),
        time: input.time.trim(),
        participants: input.participants.trim(),
        category: nextCategory,
        firstPosition:
          nextCategory === 'game'
            ? (input.firstPosition !== undefined ? input.firstPosition : existing.firstPosition ?? '').trim()
            : '',
        secondPosition:
          nextCategory === 'game'
            ? (input.secondPosition !== undefined ? input.secondPosition : existing.secondPosition ?? '').trim()
            : '',
        completed: input.completed !== undefined ? input.completed : Boolean(existing.completed),
        youtubeUrl: input.youtubeUrl?.trim() ?? existing.youtubeUrl ?? '',
        updatedAt: now,
        localImageUri: combinedLocalUris[0],
        localImageUris: combinedLocalUris,
        localAudioUri:
          input.audio === null
            ? undefined
            : input.audio
              ? input.audio.uri
              : existing.localAudioUri,
        imageUrls: keptImageUrls,
        imageUrl: joinImageUrls(keptImageUrls),
        audioUrl: input.audio === null ? '' : existing.audioUrl,
        syncStatus: 'pending',
      };

      if (!activeSettings.scriptUrl.trim()) {
        const nextList = eventsRef.current.map((e) => (e.id === existing.id ? updatedLocal : e));
        await persistEvents(nextList);
        return { ok: true, synced: false };
      }

      setIsSaving(true);
      setSyncError(null);
      try {
        const unsyncedLocals: MediaAttachment[] =
          existing.syncStatus !== 'synced'
            ? keptLocalUris.map((uri, idx) => ({
                uri,
                fileName: `image_${existing.id}_${idx + 1}.jpg`,
                mimeType: 'image/jpeg',
              }))
            : [];

        const imagesToEncode = [...unsyncedLocals, ...newImages].slice(0, remainingSlots);

        const audioToEncode: MediaAttachment | undefined =
          input.audio ??
          (existing.syncStatus !== 'synced' && !existing.audioUrl && updatedLocal.localAudioUri
            ? {
                uri: updatedLocal.localAudioUri,
                fileName: `audio_${existing.id}.m4a`,
                mimeType: 'audio/mp4',
              }
            : undefined);

        const [encodedImages, encodedAudio] = await Promise.all([
          encodeImageList(imagesToEncode),
          encodeAttachment(audioToEncode),
        ]);

        const saved = await saveEventToSheet(
          activeSettings.scriptUrl,
          {
            action: 'update',
            id: existing.id,
            program: updatedLocal.program,
            time: updatedLocal.time,
            participants: updatedLocal.participants,
            category: updatedLocal.category ?? '',
            firstPosition: updatedLocal.firstPosition ?? '',
            secondPosition: updatedLocal.secondPosition ?? '',
            completed: Boolean(updatedLocal.completed),
            keptImageUrls,
            audioUrl: input.audio === null ? '' : existing.audioUrl,
            youtubeUrl: updatedLocal.youtubeUrl,
            images: encodedImages,
            audio: encodedAudio,
          },
          activeSettings.apiSecret
        );

        const nextList = eventsRef.current.map((e) => (e.id === existing.id ? saved : e));
        await persistEvents(nextList);
        await persistSettings({ ...activeSettings, lastSyncedAt: new Date().toISOString() });
        return { ok: true, synced: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update event.';
        const nextList = eventsRef.current.map((e) =>
          e.id === existing.id ? { ...updatedLocal, syncStatus: 'error' as const } : e
        );
        await persistEvents(nextList);
        setSyncError(message);
        return { ok: true, synced: false, error: message };
      } finally {
        setIsSaving(false);
      }
    },
    [persistEvents, persistSettings]
  );

  const retryPendingEvent = useCallback(
    async (event: EventItem) => {
      const activeSettings = settingsRef.current;
      if (!activeSettings.scriptUrl.trim()) {
        return { ok: false, error: 'Configure your Google Apps Script URL in Setup first.' };
      }

      setIsSaving(true);
      setSyncError(null);
      try {
        const keptImageUrls = parseImageUrls(event.imageUrls ?? event.imageUrl);
        const localUris =
          event.localImageUris ?? (event.localImageUri ? [event.localImageUri] : []);
        const imageList: MediaAttachment[] = localUris.map((uri, idx) => ({
          uri,
          fileName: `image_${event.id}_${idx + 1}.jpg`,
          mimeType: 'image/jpeg',
        }));

        const audioMedia: MediaAttachment | undefined = event.localAudioUri
          ? {
              uri: event.localAudioUri,
              fileName: `audio_${event.id}.m4a`,
              mimeType: 'audio/mp4',
            }
          : undefined;

        const [encodedImages, encodedAudio] = await Promise.all([
          encodeImageList(imageList),
          encodeAttachment(audioMedia),
        ]);

        const saved = await saveEventToSheet(
          activeSettings.scriptUrl,
          {
            action: 'update',
            id: event.id,
            program: event.program,
            time: event.time,
            participants: event.participants,
            category: event.category ?? '',
            firstPosition: event.category === 'game' ? event.firstPosition ?? '' : '',
            secondPosition: event.category === 'game' ? event.secondPosition ?? '' : '',
            completed: Boolean(event.completed),
            keptImageUrls,
            audioUrl: event.audioUrl,
            youtubeUrl: event.youtubeUrl,
            images: encodedImages,
            audio: encodedAudio,
          },
          activeSettings.apiSecret
        );

        const nextList = eventsRef.current.map((e) => (e.id === event.id ? saved : e));
        await persistEvents(nextList);
        await persistSettings({ ...activeSettings, lastSyncedAt: new Date().toISOString() });
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Retry failed.';
        setSyncError(message);
        return { ok: false, error: message };
      } finally {
        setIsSaving(false);
      }
    },
    [persistEvents, persistSettings]
  );

  const removeEvent = useCallback(
    async (event: EventItem) => {
      const activeSettings = settingsRef.current;
      const filtered = eventsRef.current.filter((e) => e.id !== event.id);
      await persistEvents(filtered);

      if (!activeSettings.scriptUrl.trim() || event.syncStatus !== 'synced') {
        return { ok: true };
      }

      try {
        await deleteEventFromSheet(activeSettings.scriptUrl, event.id, activeSettings.apiSecret);
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to delete from Google Sheet.';
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [persistEvents]
  );

  const reorderEvents = useCallback(
    async (orderedEvents: EventItem[]) => {
      const normalized = sortEventsByTime(orderedEvents);
      setEvents(normalized);
      try {
        await AsyncStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(normalized));
      } catch {
        // Ignore storage write failures
      }

      const activeSettings = settingsRef.current;
      if (!activeSettings.scriptUrl.trim()) {
        return { ok: true };
      }

      try {
        await reorderEventsInSheet(
          activeSettings.scriptUrl,
          normalized.map((e) => e.id),
          activeSettings.apiSecret
        );
        await persistSettings({ ...activeSettings, lastSyncedAt: new Date().toISOString() });
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to sync order to Google Sheet.';
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [persistSettings]
  );

  const toggleEventCompleted = useCallback(
    async (event: EventItem) => {
      const nextCompleted = !event.completed;
      const activeSettings = settingsRef.current;
      const canSync = Boolean(activeSettings.scriptUrl.trim()) && event.syncStatus === 'synced';

      const optimisticList = eventsRef.current.map((e) =>
        e.id === event.id
          ? {
              ...e,
              completed: nextCompleted,
              syncStatus: canSync ? ('pending' as const) : e.syncStatus,
            }
          : e
      );
      await persistEvents(optimisticList);

      if (!canSync) {
        return { ok: true };
      }

      try {
        const saved = await saveEventToSheet(
          activeSettings.scriptUrl,
          {
            action: 'update',
            id: event.id,
            completed: nextCompleted,
          },
          activeSettings.apiSecret
        );
        const syncedList = eventsRef.current.map((e) => (e.id === event.id ? saved : e));
        await persistEvents(syncedList);
        await persistSettings({ ...activeSettings, lastSyncedAt: new Date().toISOString() });
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update status.';
        const failedList = eventsRef.current.map((e) =>
          e.id === event.id ? { ...e, syncStatus: 'error' as const } : e
        );
        await persistEvents(failedList);
        setSyncError(message);
        return { ok: false, error: message };
      }
    },
    [persistEvents, persistSettings]
  );

  const pendingCount = events.filter((e) => e.syncStatus !== 'synced').length;

  return (
    <EventContext.Provider
      value={{
        events,
        settings,
        isHydrated,
        isSyncing,
        isSaving,
        syncError,
        pendingCount,
        syncEvents,
        addEvent,
        updateEvent,
        removeEvent,
        toggleEventCompleted,
        reorderEvents,
        retryPendingEvent,
        updateSettings,
      }}
    >
      {children}
    </EventContext.Provider>
  );
}

export function useEvents(): EventContextValue {
  const ctx = useContext(EventContext);
  if (!ctx) {
    throw new Error('useEvents must be used inside an EventProvider');
  }
  return ctx;
}

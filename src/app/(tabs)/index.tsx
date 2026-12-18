import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EventCard } from '@/components/EventCard';
import { useEvents } from '@/context/EventContext';
import { usePalette } from '@/theme/palette';
import { EventItem } from '@/types/event';
import { confirmAction } from '@/utils/confirm';

export default function EventsScreen() {
  const palette = usePalette();
  const {
    events,
    settings,
    isSyncing,
    isSaving,
    syncError,
    pendingCount,
    syncEvents,
    removeEvent,
    retryPendingEvent,
  } = useEvents();

  const [query, setQuery] = useState('');
  const [previewImage, setPreviewImage] = useState<{ uri: string; driveUrl?: string } | null>(
    null
  );

  const isConfigured = settings.scriptUrl.trim().length > 0;

  const filteredEvents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return events;
    return events.filter(
      (ev) =>
        ev.program.toLowerCase().includes(q) ||
        ev.participants.toLowerCase().includes(q) ||
        ev.time.toLowerCase().includes(q)
    );
  }, [events, query]);

  const handleEdit = (event: EventItem) => {
    router.push({ pathname: '/event-form', params: { eventId: event.id } });
  };

  const handleDelete = (event: EventItem) => {
    confirmAction(
      'Delete Event',
      `Remove "${event.program}" from the app and Google Sheet?`,
      'Delete',
      () => {
        void removeEvent(event).then((res) => {
          if (!res.ok && res.error) {
            Alert.alert('Delete Warning', res.error);
          }
        });
      }
    );
  };

  const handleRetry = async (event: EventItem) => {
    const res = await retryPendingEvent(event);
    if (!res.ok && res.error) {
      Alert.alert('Sync Failed', res.error);
    }
  };

  const formatLastSynced = (iso?: string) => {
    if (!iso) return 'Not synced yet';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Synced';
    return `Synced ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTitleBlock}>
          <Text style={[styles.title, { color: palette.text }]}>Events</Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.dot,
                { backgroundColor: isConfigured ? palette.success : palette.warning },
              ]}
            />
            <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
              {isSyncing
                ? 'Syncing with Google Sheet...'
                : isConfigured
                  ? formatLastSynced(settings.lastSyncedAt)
                  : 'Sheet not connected'}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => void syncEvents()}
            disabled={isSyncing || !isConfigured}
            style={[
              styles.iconButton,
              {
                backgroundColor: palette.card,
                borderColor: palette.border,
                opacity: isConfigured ? 1 : 0.45,
              },
            ]}
            accessibilityLabel="Sync with Google Sheet"
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color={palette.primary} />
            ) : (
              <Ionicons name="sync-outline" size={20} color={palette.primary} />
            )}
          </Pressable>

          <Pressable
            onPress={() => router.push('/event-form')}
            style={[styles.addButton, { backgroundColor: palette.primary }]}
          >
            <Ionicons name="add" size={20} color={palette.primaryText} />
            <Text style={[styles.addButtonText, { color: palette.primaryText }]}>Add Event</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.controlsWrap}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={palette.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search program, time, or participants..."
            placeholderTextColor={palette.textMuted}
            style={[styles.searchInput, { color: palette.text }]}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={palette.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {!isConfigured ? (
          <Pressable
            onPress={() => router.push('/settings')}
            style={[
              styles.banner,
              { backgroundColor: palette.warningSoft, borderColor: palette.warning },
            ]}
          >
            <Ionicons name="information-circle-outline" size={20} color={palette.warning} />
            <View style={styles.bannerBody}>
              <Text style={[styles.bannerTitle, { color: palette.text }]}>
                Connect Google Sheets & Drive
              </Text>
              <Text style={[styles.bannerText, { color: palette.textSecondary }]}>
                Tap here to paste your Apps Script Web App URL and enable live two-way sync.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={palette.textSecondary} />
          </Pressable>
        ) : null}

        {syncError ? (
          <View
            style={[
              styles.banner,
              { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={20} color={palette.danger} />
            <Text style={[styles.errorBannerText, { color: palette.text }]}>{syncError}</Text>
          </View>
        ) : null}

        {pendingCount > 0 ? (
          <View
            style={[
              styles.pendingStrip,
              { backgroundColor: palette.primarySoft, borderColor: palette.primary },
            ]}
          >
            <Text style={[styles.pendingText, { color: palette.primary }]}>
              {pendingCount} {pendingCount === 1 ? 'event' : 'events'} waiting to sync
            </Text>
            {isSaving ? <ActivityIndicator size="small" color={palette.primary} /> : null}
          </View>
        ) : null}
      </View>

      <FlatList
        data={filteredEvents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={() => void syncEvents()}
            tintColor={palette.primary}
          />
        }
        renderItem={({ item }) => (
          <EventCard
            event={item}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onRetry={handleRetry}
            onPreviewImage={(uri, driveUrl) => setPreviewImage({ uri, driveUrl })}
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={[styles.emptyIconWrap, { backgroundColor: palette.primarySoft }]}>
              <Ionicons name="calendar-clear-outline" size={34} color={palette.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>
              {query ? 'No matching events' : 'No events yet'}
            </Text>
            <Text style={[styles.emptySubtitle, { color: palette.textSecondary }]}>
              {query
                ? 'Try searching for a different program or participant.'
                : 'Tap "Add Event" to create an event with photos & audio, or pull down to sync rows from your Google Sheet.'}
            </Text>
          </View>
        }
      />

      <Modal
        visible={Boolean(previewImage)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalClose} onPress={() => setPreviewImage(null)}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </Pressable>
          {previewImage ? (
            <Image
              source={{ uri: previewImage.uri }}
              style={styles.fullImage}
              resizeMode="contain"
            />
          ) : null}
          {previewImage?.driveUrl ? (
            <Pressable
              onPress={() => WebBrowser.openBrowserAsync(previewImage.driveUrl!)}
              style={[styles.openDriveBtn, { backgroundColor: palette.primary }]}
            >
              <Ionicons name="open-outline" size={18} color="#FFFFFF" />
              <Text style={styles.openDriveText}>Open Original in Google Drive</Text>
            </Pressable>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  headerTitleBlock: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 12,
  },
  addButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  controlsWrap: {
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 8,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  bannerBody: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  bannerText: {
    fontSize: 12,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  pendingStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  pendingText: {
    fontSize: 12,
    fontWeight: '600',
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  separator: {
    height: 12,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 56,
    paddingHorizontal: 24,
    gap: 12,
  },
  emptyIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalClose: {
    position: 'absolute',
    top: 52,
    right: 20,
    zIndex: 10,
    padding: 8,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 20,
  },
  fullImage: {
    width: '100%',
    height: '72%',
  },
  openDriveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 16,
  },
  openDriveText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useEvents } from '@/context/EventContext';
import { usePalette } from '@/theme/palette';
import { showAppAlert } from '@/utils/appAlert';

const SETUP_STEPS = [
  {
    title: '1. Create a Google Sheet',
    body: 'Open sheets.google.com and create a blank spreadsheet. The script automatically creates an "Events" tab and header row on the first request.',
  },
  {
    title: '2. Open Apps Script',
    body: 'In your Google Sheet menu, click Extensions -> Apps Script. Replace Code.gs with the script in apps-script/Code.gs inside your project folder.',
  },
  {
    title: '3. Configure Drive Folder (Optional)',
    body: 'Leave DRIVE_FOLDER_ID empty to auto-create an "EventDesk Media" folder in Google Drive, or paste a specific Drive folder ID.',
  },
  {
    title: '4. Deploy as Web App',
    body: 'Click Deploy -> New deployment -> Web app. Set "Execute as: Me" and "Who has access: Anyone". Authorize Sheets & Drive permissions.',
  },
  {
    title: '5. Paste the Web App URL Below',
    body: 'Copy the https://script.google.com/macros/s/.../exec URL and tap "Save & Test Connection". Direct Sheet edits will now sync automatically when you open the app.',
  },
];

export default function SettingsScreen() {
  const palette = usePalette();
  const { settings, events, isSyncing, updateSettings, syncEvents } = useEvents();

  const [scriptUrl, setScriptUrl] = useState(settings.scriptUrl);
  const [apiSecret, setApiSecret] = useState(settings.apiSecret);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    setScriptUrl(settings.scriptUrl);
    setApiSecret(settings.apiSecret);
  }, [settings.scriptUrl, settings.apiSecret]);

  const handleSaveAndTest = async () => {
    const trimmedUrl = scriptUrl.trim();
    if (!trimmedUrl) {
      showAppAlert({
        title: 'URL Required',
        message: 'Please paste your Google Apps Script Web App URL.',
        tone: 'warning',
      });
      return;
    }

    if (!trimmedUrl.startsWith('https://script.google.com/')) {
      showAppAlert({
        title: 'Check URL Format',
        message:
          'A Google Apps Script Web App URL usually starts with https://script.google.com/macros/s/...',
        tone: 'warning',
      });
    }

    setStatusBanner(null);
    const updated = await updateSettings({
      scriptUrl: trimmedUrl,
      apiSecret: apiSecret.trim(),
    });

    const result = await syncEvents(updated);
    if (result.ok) {
      setStatusBanner({
        type: 'success',
        message: `Connected! Synced ${result.count ?? 0} event(s) from your Google Sheet.`,
      });
      router.replace('/');
    } else {
      setStatusBanner({
        type: 'error',
        message: result.error || 'Could not reach the Google Apps Script Web App.',
      });
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: palette.text }]}>Sheet & Drive Setup</Text>
        <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
          Connect your Google Apps Script webhook to sync rows and upload images/audio to Drive.
        </Text>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={[styles.label, { color: palette.text }]}>Apps Script Web App URL</Text>
          <TextInput
            value={scriptUrl}
            onChangeText={setScriptUrl}
            placeholder="https://script.google.com/macros/s/.../exec"
            placeholderTextColor={palette.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: palette.inputBg,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />

          <Text style={[styles.label, { color: palette.text }]}>API Secret (Optional)</Text>
          <TextInput
            value={apiSecret}
            onChangeText={setApiSecret}
            placeholder="Must match API_SECRET in Code.gs if set"
            placeholderTextColor={palette.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={[
              styles.input,
              {
                backgroundColor: palette.inputBg,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />

          <Pressable
            onPress={() => void handleSaveAndTest()}
            disabled={isSyncing}
            style={[
              styles.saveBtn,
              { backgroundColor: palette.primary, opacity: isSyncing ? 0.75 : 1 },
            ]}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="checkmark-done-outline" size={18} color="#FFFFFF" />
            )}
            <Text style={styles.saveBtnText}>
              {isSyncing ? 'Testing Connection...' : 'Save & Test Connection'}
            </Text>
          </Pressable>

          {statusBanner ? (
            <View
              style={[
                styles.statusBox,
                {
                  backgroundColor:
                    statusBanner.type === 'success' ? palette.successSoft : palette.dangerSoft,
                  borderColor:
                    statusBanner.type === 'success' ? palette.success : palette.danger,
                },
              ]}
            >
              <Ionicons
                name={statusBanner.type === 'success' ? 'checkmark-circle' : 'alert-circle'}
                size={18}
                color={statusBanner.type === 'success' ? palette.success : palette.danger}
              />
              <Text style={[styles.statusText, { color: palette.text }]}>
                {statusBanner.message}
              </Text>
            </View>
          ) : null}

          <View style={[styles.statsRow, { borderTopColor: palette.border }]}>
            <Text style={[styles.statText, { color: palette.textSecondary }]}>
              Cached Events: {events.length}
            </Text>
            <Text style={[styles.statText, { color: palette.textSecondary }]}>
              {settings.lastSyncedAt
                ? `Last Sync: ${new Date(settings.lastSyncedAt).toLocaleString()}`
                : 'Never synced'}
            </Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.guideHeader}>
            <Ionicons name="book-outline" size={18} color={palette.primary} />
            <Text style={[styles.guideTitle, { color: palette.text }]}>
              How to Set Up Google Apps Script & Drive
            </Text>
          </View>

          {SETUP_STEPS.map((step) => (
            <View
              key={step.title}
              style={[styles.stepItem, { backgroundColor: palette.cardElevated }]}
            >
              <Text style={[styles.stepTitle, { color: palette.text }]}>{step.title}</Text>
              <Text style={[styles.stepBody, { color: palette.textSecondary }]}>{step.body}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 36,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 4,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    marginTop: 6,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  statusText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  statsRow: {
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 4,
  },
  statText: {
    fontSize: 12,
  },
  guideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  guideTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  stepItem: {
    padding: 12,
    borderRadius: 12,
    gap: 4,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  stepBody: {
    fontSize: 13,
    lineHeight: 19,
  },
});

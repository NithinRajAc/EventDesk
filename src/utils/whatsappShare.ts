import * as Sharing from 'expo-sharing';
import { Alert, Linking, Platform, Share } from 'react-native';

interface ShareMediaOptions {
  kind: 'audio' | 'youtube' | 'image';
  program?: string;
  remoteUrl?: string;
  localUri?: string;
  mimeType?: string;
}

async function openWhatsAppText(message: string): Promise<void> {
  const encoded = encodeURIComponent(message);
  const whatsappDeepLink = `whatsapp://send?text=${encoded}`;
  const webFallback = `https://wa.me/?text=${encoded}`;

  if (Platform.OS !== 'web') {
    try {
      const canOpen = await Linking.canOpenURL(whatsappDeepLink);
      if (canOpen) {
        await Linking.openURL(whatsappDeepLink);
        return;
      }
    } catch {
      // Fall through to wa.me / system share
    }
  }

  try {
    await Linking.openURL(webFallback);
  } catch {
    await Share.share({ message });
  }
}

export async function shareMediaOnWhatsApp({
  kind,
  program,
  remoteUrl,
  localUri,
  mimeType,
}: ShareMediaOptions): Promise<void> {
  const label =
    kind === 'youtube' ? 'Video' : kind === 'audio' ? 'Audio' : 'Image';
  const titlePrefix = program?.trim() ? `${program.trim()} (${label})` : label;

  const cleanRemote = remoteUrl?.trim();
  if (cleanRemote) {
    await openWhatsAppText(`${titlePrefix}\n${cleanRemote}`);
    return;
  }

  if (localUri) {
    if (Platform.OS === 'web') {
      Alert.alert(
        'Save First to Share',
        'Save this event to upload the file to Google Drive, then share its link on WhatsApp.'
      );
      return;
    }

    const available = await Sharing.isAvailableAsync();
    if (!available) {
      Alert.alert('Sharing Unavailable', 'File sharing is not supported on this device.');
      return;
    }

    await Sharing.shareAsync(localUri, {
      mimeType,
      dialogTitle: `Share ${titlePrefix} on WhatsApp`,
    });
    return;
  }

  Alert.alert('Nothing to Share', `Attach or add a ${label.toLowerCase()} first.`);
}

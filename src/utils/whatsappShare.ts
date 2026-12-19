import * as Sharing from 'expo-sharing';
import { Linking, Platform, Share } from 'react-native';

import { showAppAlert } from '@/utils/appAlert';

interface ShareMediaOptions {
  kind: 'audio' | 'youtube' | 'image';
  program?: string;
  remoteUrl?: string;
  localUri?: string;
  localUris?: string[];
  mimeType?: string;
  count?: number;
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
  localUris,
  mimeType,
  count,
}: ShareMediaOptions): Promise<void> {
  const isPluralImages = kind === 'image' && (count ?? 1) > 1;
  const label =
    kind === 'youtube'
      ? 'Video'
      : kind === 'audio'
        ? 'Audio'
        : isPluralImages
          ? 'Images'
          : 'Image';
  const titlePrefix = program?.trim() ? `${program.trim()} (${label})` : label;

  const cleanRemote = remoteUrl?.trim();
  if (cleanRemote) {
    await openWhatsAppText(`${titlePrefix}\n${cleanRemote}`);
    return;
  }

  const singleLocal = localUri || (localUris && localUris.length === 1 ? localUris[0] : undefined);
  if (localUris && localUris.length > 1) {
    showAppAlert({
      title: 'Save Event First',
      message:
        'Save the event to upload these images to Google Drive first, or select 1 local image to share immediately.',
      tone: 'warning',
    });
    return;
  }

  if (singleLocal) {
    if (Platform.OS === 'web') {
      showAppAlert({
        title: 'Save First to Share',
        message:
          'Save this event to upload the file to Google Drive, then share its link on WhatsApp.',
        tone: 'info',
      });
      return;
    }

    const available = await Sharing.isAvailableAsync();
    if (!available) {
      showAppAlert({
        title: 'Sharing Unavailable',
        message: 'File sharing is not supported on this device.',
        tone: 'warning',
      });
      return;
    }

    await Sharing.shareAsync(singleLocal, {
      mimeType,
      dialogTitle: `Share ${titlePrefix} on WhatsApp`,
    });
    return;
  }

  showAppAlert({
    title: 'Nothing to Share',
    message: `Attach or add a ${label.toLowerCase()} first.`,
    tone: 'info',
  });
}

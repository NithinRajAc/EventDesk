import { File } from 'expo-file-system';
import { Platform } from 'react-native';

export const MAX_EVENT_IMAGES = 5;

/**
 * Parses a single URL string, newline/comma-separated URLs, or array of URLs
 * into a clean array capped at MAX_EVENT_IMAGES.
 */
export function parseImageUrls(raw?: string | string[]): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(/[\r\n,]+/);
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const trimmed = String(item || '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
    if (result.length >= MAX_EVENT_IMAGES) break;
  }

  return result;
}

export function joinImageUrls(urls: string[]): string {
  return parseImageUrls(urls).join('\n');
}

/**
 * Extracts a Google Drive file ID from common Drive sharing or direct URLs:
 * - https://drive.google.com/file/d/<ID>/view?usp=sharing
 * - https://drive.google.com/open?id=<ID>
 * - https://drive.google.com/uc?export=view&id=<ID>
 * - https://drive.google.com/thumbnail?id=<ID>&sz=w1000
 */
export function extractDriveFileId(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  const filePathMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (filePathMatch?.[1]) {
    return filePathMatch[1];
  }

  const queryIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryIdMatch?.[1]) {
    return queryIdMatch[1];
  }

  return null;
}

/**
 * Converts a Google Drive share URL into a direct thumbnail/image URL
 * that renders reliably inside React Native <Image> / expo-image.
 */
export function getDisplayImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  const fileId = extractDriveFileId(trimmed);
  if (fileId) {
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`;
  }

  return trimmed;
}

/**
 * Converts a Google Drive share URL into a direct download/stream URL
 * compatible with expo-audio.
 */
export function getPlayableAudioUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;

  const fileId = extractDriveFileId(trimmed);
  if (fileId) {
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }

  return trimmed;
}

/**
 * Reads a local file URI (from ImagePicker, DocumentPicker, or AudioRecorder)
 * as a raw base64 string for sending to Google Apps Script.
 */
export async function readFileAsBase64(uri: string): Promise<string> {
  if (Platform.OS === 'web') {
    const response = await fetch(uri);
    const blob = await response.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIndex = result.indexOf(',');
        resolve(commaIndex !== -1 ? result.slice(commaIndex + 1) : result);
      };
      reader.onerror = () => reject(new Error('Failed to read file as base64 on web.'));
      reader.readAsDataURL(blob);
    });
  }

  const file = new File(uri);
  return await file.base64();
}

export function inferMimeType(fileName: string, kind: 'image' | 'audio'): string {
  const lower = fileName.toLowerCase();
  if (kind === 'image') {
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.heic')) return 'image/heic';
    return 'image/jpeg';
  }
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  return 'audio/mp4';
}

export type SyncStatus = 'synced' | 'pending' | 'error';

export interface EventItem {
  id: string;
  rowNumber?: number;
  program: string;
  time: string;
  participants: string;
  imageUrl?: string;
  audioUrl?: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
  localImageUri?: string;
  localAudioUri?: string;
}

export interface MediaAttachment {
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
}

export interface EncodedMediaPayload {
  base64: string;
  fileName: string;
  mimeType: string;
}

export interface CreateEventInput {
  program: string;
  time: string;
  participants: string;
  image?: MediaAttachment | null;
  audio?: MediaAttachment | null;
}

export interface AppSettings {
  scriptUrl: string;
  apiSecret: string;
  lastSyncedAt?: string;
}

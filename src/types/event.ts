export type SyncStatus = 'synced' | 'pending' | 'error';

export type EventCategory = 'song' | 'dance' | 'game';

export interface EventItem {
  id: string;
  rowNumber?: number;
  program: string;
  time: string;
  participants: string;
  category?: EventCategory | '';
  firstPosition?: string;
  secondPosition?: string;
  completed?: boolean;
  imageUrl?: string;
  imageUrls?: string[];
  audioUrl?: string;
  youtubeUrl?: string;
  updatedAt: string;
  syncStatus?: SyncStatus;
  localImageUri?: string;
  localImageUris?: string[];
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
  category?: EventCategory | '';
  firstPosition?: string;
  secondPosition?: string;
  completed?: boolean;
  images?: MediaAttachment[];
  keptImageUrls?: string[];
  keptLocalImageUris?: string[];
  audio?: MediaAttachment | null;
  youtubeUrl?: string;
}

export interface AppSettings {
  scriptUrl: string;
  apiSecret: string;
  lastSyncedAt?: string;
}

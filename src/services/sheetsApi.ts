import { normalizeCategory } from '@/constants/categories';
import { EncodedMediaPayload, EventItem } from '@/types/event';
import { parseImageUrls } from '@/utils/driveMedia';

interface GasListResponse {
  ok: boolean;
  events?: EventItem[];
  syncedAt?: string;
  error?: string;
}

interface GasMutateResponse {
  ok: boolean;
  event?: EventItem;
  deleted?: boolean;
  error?: string;
}

function normalizeScriptUrl(scriptUrl: string): string {
  const trimmed = scriptUrl.trim();
  if (!trimmed) {
    throw new Error('Google Apps Script Web App URL is not configured.');
  }
  return trimmed;
}

function buildGetUrl(scriptUrl: string, apiSecret?: string): string {
  const base = normalizeScriptUrl(scriptUrl);
  const separator = base.includes('?') ? '&' : '?';
  const params = new URLSearchParams();
  params.set('action', 'list');
  params.set('_t', String(Date.now()));
  if (apiSecret?.trim()) {
    params.set('secret', apiSecret.trim());
  }
  return `${base}${separator}${params.toString()}`;
}

async function parseGasJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(
      `Unexpected response from Google Apps Script (HTTP ${response.status}). Make sure the Web App is deployed with "Who has access: Anyone".`
    );
  }
}

function parseCompletedFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  const str = String(val ?? '').trim().toLowerCase();
  return str === 'true' || str === 'yes' || str === 'done' || str === 'completed' || str === '1';
}

export async function fetchEventsFromSheet(
  scriptUrl: string,
  apiSecret?: string
): Promise<{ events: EventItem[]; syncedAt: string }> {
  const url = buildGetUrl(scriptUrl, apiSecret);
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  });

  const data = await parseGasJson<GasListResponse>(response);
  if (!data.ok) {
    throw new Error(data.error || 'Failed to sync events from Google Sheet.');
  }

  const events = (data.events ?? []).map((ev) => {
    const imageUrls = parseImageUrls(ev.imageUrls?.length ? ev.imageUrls : ev.imageUrl);
    return {
      ...ev,
      category: normalizeCategory(ev.category),
      firstPosition: String(ev.firstPosition ?? '').trim(),
      secondPosition: String(ev.secondPosition ?? '').trim(),
      completed: parseCompletedFlag(ev.completed),
      imageUrls,
      imageUrl: imageUrls[0] ?? '',
      syncStatus: 'synced' as const,
    };
  });

  return {
    events,
    syncedAt: data.syncedAt || new Date().toISOString(),
  };
}

export interface MutateEventPayload {
  action: 'create' | 'update';
  id: string;
  program?: string;
  time?: string;
  participants?: string;
  category?: string;
  firstPosition?: string;
  secondPosition?: string;
  completed?: boolean;
  imageUrl?: string;
  keptImageUrls?: string[];
  audioUrl?: string;
  youtubeUrl?: string;
  image?: EncodedMediaPayload | null;
  images?: EncodedMediaPayload[];
  audio?: EncodedMediaPayload | null;
}

export async function saveEventToSheet(
  scriptUrl: string,
  payload: MutateEventPayload,
  apiSecret?: string
): Promise<EventItem> {
  const url = normalizeScriptUrl(scriptUrl);
  const body = JSON.stringify({
    ...payload,
    secret: apiSecret?.trim() || undefined,
  });

  // Use text/plain to avoid CORS preflight failures on Google Apps Script Web Apps
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body,
  });

  const data = await parseGasJson<GasMutateResponse>(response);
  if (!data.ok || !data.event) {
    throw new Error(data.error || 'Failed to save event to Google Sheet.');
  }

  const imageUrls = parseImageUrls(
    data.event.imageUrls?.length ? data.event.imageUrls : data.event.imageUrl
  );

  return {
    ...data.event,
    category: normalizeCategory(data.event.category),
    firstPosition: String(data.event.firstPosition ?? '').trim(),
    secondPosition: String(data.event.secondPosition ?? '').trim(),
    completed: parseCompletedFlag(data.event.completed),
    imageUrls,
    imageUrl: imageUrls[0] ?? '',
    syncStatus: 'synced',
  };
}

export async function deleteEventFromSheet(
  scriptUrl: string,
  id: string,
  apiSecret?: string
): Promise<void> {
  const url = normalizeScriptUrl(scriptUrl);
  const body = JSON.stringify({
    action: 'delete',
    id,
    secret: apiSecret?.trim() || undefined,
  });

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body,
  });

  const data = await parseGasJson<GasMutateResponse>(response);
  if (!data.ok) {
    throw new Error(data.error || 'Failed to delete event from Google Sheet.');
  }
}

export async function reorderEventsInSheet(
  scriptUrl: string,
  orderedIds: string[],
  apiSecret?: string
): Promise<void> {
  const url = normalizeScriptUrl(scriptUrl);
  const body = JSON.stringify({
    action: 'reorder',
    orderedIds,
    secret: apiSecret?.trim() || undefined,
  });

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body,
  });

  const data = await parseGasJson<GasMutateResponse>(response);
  if (!data.ok) {
    throw new Error(data.error || 'Failed to save event order to Google Sheet.');
  }
}

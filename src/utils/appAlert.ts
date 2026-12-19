import { Ionicons } from '@expo/vector-icons';

export type AppAlertTone = 'info' | 'warning' | 'danger' | 'success';

export interface AppAlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface AppAlertOptions {
  title: string;
  message?: string;
  tone?: AppAlertTone;
  icon?: keyof typeof Ionicons.glyphMap;
  buttons?: AppAlertButton[];
  dismissable?: boolean;
}

export interface NormalizedAppAlert extends AppAlertOptions {
  id: number;
  tone: AppAlertTone;
  buttons: AppAlertButton[];
  dismissable: boolean;
}

type AlertListener = (alert: NormalizedAppAlert) => void;

let listener: AlertListener | null = null;
let pendingQueue: NormalizedAppAlert[] = [];
let nextAlertId = 1;

function inferTone(options: AppAlertOptions): AppAlertTone {
  if (options.tone) return options.tone;
  if (options.buttons?.some((b) => b.style === 'destructive')) return 'danger';

  const lower = options.title.toLowerCase();
  if (lower.includes('fail') || lower.includes('error') || lower.includes('delete')) {
    return 'danger';
  }
  if (
    lower.includes('required') ||
    lower.includes('warning') ||
    lower.includes('invalid') ||
    lower.includes('limit') ||
    lower.includes('permission') ||
    lower.includes('check') ||
    lower.includes('recording') ||
    lower.includes('unavailable')
  ) {
    return 'warning';
  }
  if (lower.includes('success') || lower.includes('synced') || lower.includes('saved')) {
    return 'success';
  }
  return 'info';
}

export function registerAlertListener(fn: AlertListener): () => void {
  listener = fn;
  if (pendingQueue.length > 0) {
    const queued = [...pendingQueue];
    pendingQueue = [];
    queued.forEach((item) => fn(item));
  }
  return () => {
    if (listener === fn) {
      listener = null;
    }
  };
}

export function showAppAlert(options: AppAlertOptions): void {
  const buttons: AppAlertButton[] =
    options.buttons && options.buttons.length > 0 ? options.buttons : [{ text: 'OK' }];

  const hasCancel = buttons.some((b) => b.style === 'cancel');
  const normalized: NormalizedAppAlert = {
    ...options,
    id: nextAlertId++,
    tone: inferTone(options),
    buttons,
    dismissable: options.dismissable ?? (buttons.length === 1 || hasCancel),
  };

  if (listener) {
    listener(normalized);
  } else {
    pendingQueue.push(normalized);
  }
}

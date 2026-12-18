import { EventCategory } from '@/types/event';

export interface CategoryMeta {
  id: EventCategory;
  label: string;
  icon: 'musical-notes' | 'body' | 'game-controller';
  color: string;
  darkColor: string;
  bg: string;
  darkBg: string;
}

export const EVENT_CATEGORIES: CategoryMeta[] = [
  {
    id: 'song',
    label: 'Song',
    icon: 'musical-notes',
    color: '#7C3AED',
    darkColor: '#A78BFA',
    bg: '#EDE9FE',
    darkBg: 'rgba(139, 92, 246, 0.2)',
  },
  {
    id: 'dance',
    label: 'Dance',
    icon: 'body',
    color: '#DB2777',
    darkColor: '#F472B6',
    bg: '#FCE7F3',
    darkBg: 'rgba(236, 72, 153, 0.2)',
  },
  {
    id: 'game',
    label: 'Game',
    icon: 'game-controller',
    color: '#EA580C',
    darkColor: '#FB923C',
    bg: '#FFEDD5',
    darkBg: 'rgba(249, 115, 22, 0.2)',
  },
];

export function normalizeCategory(raw?: string | null): EventCategory | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === 'song' || cleaned === 'dance' || cleaned === 'game') {
    return cleaned;
  }
  return undefined;
}

export function getCategoryMeta(
  raw?: string | null,
  isDark = false
): { id: EventCategory; label: string; icon: CategoryMeta['icon']; color: string; bg: string } | null {
  const id = normalizeCategory(raw);
  if (!id) return null;
  const found = EVENT_CATEGORIES.find((c) => c.id === id);
  if (!found) return null;
  return {
    id: found.id,
    label: found.label,
    icon: found.icon,
    color: isDark ? found.darkColor : found.color,
    bg: isDark ? found.darkBg : found.bg,
  };
}

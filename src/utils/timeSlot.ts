import type { EventItem } from '@/types/event';

export interface TimeSuggestion {
  time: string;
  minutes: number;
  hint: string;
}

export interface NearbyScheduleContext {
  above: { event: EventItem; minutes: number; formattedTime: string } | null;
  below: { event: EventItem; minutes: number; formattedTime: string } | null;
  atSameTime: EventItem[];
  suggestions: TimeSuggestion[];
}

/**
 * Parses a time string (e.g. "10:30 AM", "14:45", "Dec 18, 2026 • 4:30 PM",
 * or an ISO timestamp from Google Sheets) into minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(raw?: string): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 12-hour format anywhere in the string, e.g. "10:30 AM" or "9 AM"
  const twelveHourMatch = trimmed.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(AM|PM)\b/i);
  if (twelveHourMatch) {
    let hour = Number(twelveHourMatch[1]);
    const minute = twelveHourMatch[2] ? Number(twelveHourMatch[2]) : 0;
    const period = twelveHourMatch[3].toUpperCase();
    if (period === 'AM' && hour === 12) hour = 0;
    if (period === 'PM' && hour !== 12) hour += 12;
    return hour * 60 + minute;
  }

  // ISO timestamp (e.g. Google Sheets returning 1899-12-30T...Z for time cells)
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const date = new Date(trimmed);
    if (!Number.isNaN(date.getTime())) {
      return date.getHours() * 60 + date.getMinutes();
    }
  }

  // 24-hour format, e.g. "14:30" or "09:05"
  const twentyFourHourMatch = trimmed.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (twentyFourHourMatch) {
    const hour = Number(twentyFourHourMatch[1]);
    const minute = Number(twentyFourHourMatch[2]);
    return hour * 60 + minute;
  }

  return null;
}

/**
 * Formats minutes since midnight (0..1439) into "h:mm AM/PM".
 */
export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(clamped / 60);
  const minute = clamped % 60;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute < 10 ? '0' : ''}${minute} ${period}`;
}

/**
 * Normalizes any stored/sheet time value for clean time-only display.
 */
export function displayTimeOnly(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const mins = parseTimeToMinutes(trimmed);
  if (mins !== null) {
    return formatMinutesToTime(mins);
  }
  return trimmed;
}

/**
 * Returns the current local time rounded to the nearest 5 minutes (in minutes since midnight).
 */
export function getCurrentRoundedMinutes(step = 5): number {
  const now = new Date();
  const total = now.getHours() * 60 + now.getMinutes();
  return (Math.round(total / step) * step) % 1440;
}

export function splitMinutes12h(totalMinutes: number): {
  hour12: number;
  minute: number;
  period: 'AM' | 'PM';
} {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(clamped / 60);
  const minute = clamped % 60;
  const period: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return { hour12, minute, period };
}

export function joinMinutes12h(hour12: number, minute: number, period: 'AM' | 'PM'): number {
  let hour24 = hour12 % 12;
  if (period === 'PM') hour24 += 12;
  return hour24 * 60 + (minute % 60);
}

function truncateLabel(text: string, maxLen = 16): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Computes the nearest events above (earlier) and below (later) the reference time,
 * plus smart time suggestions relative to those nearby events.
 */
export function getNearbyTimeSuggestions(
  referenceMinutes: number,
  events: EventItem[],
  excludeEventId?: string
): NearbyScheduleContext {
  const scheduled = events
    .filter((ev) => ev.id !== excludeEventId)
    .map((event) => {
      const minutes = parseTimeToMinutes(event.time);
      return minutes === null ? null : { event, minutes };
    })
    .filter((item): item is { event: EventItem; minutes: number } => item !== null)
    .sort((a, b) => a.minutes - b.minutes);

  let aboveItem: { event: EventItem; minutes: number } | null = null;
  let belowItem: { event: EventItem; minutes: number } | null = null;
  const atSameTime: EventItem[] = [];

  for (const item of scheduled) {
    if (item.minutes < referenceMinutes) {
      aboveItem = item;
    } else if (item.minutes === referenceMinutes) {
      atSameTime.push(item.event);
    } else if (!belowItem) {
      belowItem = item;
    }
  }

  const above = aboveItem
    ? {
        ...aboveItem,
        formattedTime: formatMinutesToTime(aboveItem.minutes),
      }
    : null;

  const below = belowItem
    ? {
        ...belowItem,
        formattedTime: formatMinutesToTime(belowItem.minutes),
      }
    : null;

  const candidates: { minutes: number; hint: string }[] = [];

  if (above) {
    const name = truncateLabel(above.event.program);
    candidates.push({ minutes: above.minutes + 15, hint: `15m after ${name}` });
    candidates.push({ minutes: above.minutes + 30, hint: `30m after ${name}` });
    candidates.push({ minutes: above.minutes + 60, hint: `1h after ${name}` });
  }

  if (above && below) {
    const gap = below.minutes - above.minutes;
    if (gap >= 20) {
      const rawMid = above.minutes + Math.floor(gap / 2);
      const roundedMid = Math.round(rawMid / 5) * 5;
      if (roundedMid > above.minutes && roundedMid < below.minutes) {
        candidates.push({ minutes: roundedMid, hint: 'Midpoint slot' });
      }
    }
  }

  if (below) {
    const name = truncateLabel(below.event.program);
    candidates.push({ minutes: below.minutes - 30, hint: `30m before ${name}` });
    candidates.push({ minutes: below.minutes - 15, hint: `15m before ${name}` });
    if (!above) {
      candidates.push({ minutes: below.minutes - 60, hint: `1h before ${name}` });
    }
  }

  if (!above && !below) {
    // No nearby events scheduled yet: offer clean relative slots around reference time
    candidates.push({ minutes: referenceMinutes - 30, hint: '30m earlier' });
    candidates.push({ minutes: referenceMinutes + 15, hint: '+15 min' });
    candidates.push({ minutes: referenceMinutes + 30, hint: '+30 min' });
    candidates.push({ minutes: referenceMinutes + 60, hint: '+1 hour' });
  }

  const seen = new Set<number>();
  const suggestions: TimeSuggestion[] = [];

  for (const cand of candidates) {
    const mins = cand.minutes;
    if (mins < 0 || mins >= 1440) continue;
    if (mins === referenceMinutes) continue;
    // If both above and below exist, prefer slots within or near the gap
    if (above && below && (mins <= above.minutes || mins >= below.minutes)) {
      continue;
    }
    if (seen.has(mins)) continue;
    seen.add(mins);
    suggestions.push({
      minutes: mins,
      time: formatMinutesToTime(mins),
      hint: cand.hint,
    });
  }

  // Fallback if gap between above & below was too tight (< 15 min): offer slots just before above / after below
  if (suggestions.length === 0 && above && below) {
    const fallbackPool = [
      { minutes: above.minutes - 30, hint: `30m before ${truncateLabel(above.event.program)}` },
      { minutes: above.minutes - 15, hint: `15m before ${truncateLabel(above.event.program)}` },
      { minutes: below.minutes + 15, hint: `15m after ${truncateLabel(below.event.program)}` },
      { minutes: below.minutes + 30, hint: `30m after ${truncateLabel(below.event.program)}` },
    ];
    for (const cand of fallbackPool) {
      if (cand.minutes < 0 || cand.minutes >= 1440 || seen.has(cand.minutes)) continue;
      seen.add(cand.minutes);
      suggestions.push({
        minutes: cand.minutes,
        time: formatMinutesToTime(cand.minutes),
        hint: cand.hint,
      });
    }
  }

  suggestions.sort((a, b) => a.minutes - b.minutes);

  return {
    above,
    below,
    atSameTime,
    suggestions: suggestions.slice(0, 6),
  };
}

/**
 * Sorts events chronologically by their parsed time slot (earliest first).
 * Events without a valid time are placed after scheduled events.
 */
export function sortEventsByTime(events: EventItem[]): EventItem[] {
  return [...events].sort((a, b) => {
    const minA = parseTimeToMinutes(a.time);
    const minB = parseTimeToMinutes(b.time);

    if (minA !== null && minB !== null) {
      if (minA !== minB) return minA - minB;
      const timeCmp = (a.updatedAt || '').localeCompare(b.updatedAt || '');
      if (timeCmp !== 0) return timeCmp;
      return a.id.localeCompare(b.id);
    }

    if (minA !== null) return -1;
    if (minB !== null) return 1;
    // Keep events without a time in their existing order at the bottom
    return 0;
  });
}

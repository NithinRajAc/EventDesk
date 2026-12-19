import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';

import { DEFAULT_EVENTS_TITLE } from '@/config/defaults';
import { useEvents } from '@/context/EventContext';
import { usePalette } from '@/theme/palette';

export default function TabsLayout() {
  const palette = usePalette();
  const { settings } = useEvents();
  const hasScriptUrl = settings.scriptUrl.trim().length > 0;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: hasScriptUrl
          ? { display: 'none' }
          : {
              backgroundColor: palette.card,
              borderTopColor: palette.border,
            },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: DEFAULT_EVENTS_TITLE,
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name={focused ? 'calendar' : 'calendar-outline'}
              size={size}
              color={focused ? palette.primary : palette.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Sheet Setup',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name={focused ? 'cloud' : 'cloud-outline'}
              size={size}
              color={focused ? palette.primary : palette.textMuted}
            />
          ),
        }}
      />
    </Tabs>
  );
}

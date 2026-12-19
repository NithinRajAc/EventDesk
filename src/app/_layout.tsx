import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppAlertHost } from '@/components/AppAlertHost';
import { EventProvider, useEvents } from '@/context/EventContext';
import { usePalette } from '@/theme/palette';

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { isHydrated } = useEvents();
  const palette = usePalette();
  const scheme = useColorScheme();

  useEffect(() => {
    if (isHydrated) {
      void SplashScreen.hideAsync();
    }
  }, [isHydrated]);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.card },
          headerTintColor: palette.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: palette.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="event-form"
          options={{
            presentation: 'modal',
            title: 'Event Details',
          }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <EventProvider>
          <RootNavigator />
          <AppAlertHost />
        </EventProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

import React from 'react';
import {NavigationContainer, DarkTheme, DefaultTheme} from '@react-navigation/native';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {BottomTabParamList, RootStackParamList} from './types';
import {useTheme} from '../theme/ThemeContext';
import {useLockStore} from '../store/useLockStore';
import {AppIcon} from '../components/AppIcon';
import {LiveScreen} from '../screens/LiveScreen';
import {AppsScreen} from '../screens/AppsScreen';
import {InsightsScreen} from '../screens/InsightsScreen';
import {SettingsScreen} from '../screens/SettingsScreen';
import {RequestDetailScreen} from '../screens/RequestDetailScreen';
import {VpnDisclosureScreen} from '../screens/VpnDisclosureScreen';
import {LockScreen} from '../screens/LockScreen';

const Tab = createBottomTabNavigator<BottomTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function MainTabs() {
  const {palette} = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(8, insets.bottom);
  return (
    <Tab.Navigator
      screenOptions={({route}) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: palette.bgElevated,
          borderTopColor: palette.border,
          height: 58 + bottomPad,
          paddingTop: 6,
          paddingBottom: bottomPad,
        },
        tabBarActiveTintColor: palette.accentStrong,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
        tabBarIcon: ({color}) => {
          const icon =
            route.name === 'Live'
              ? 'live'
              : route.name === 'Apps'
                ? 'apps'
                : route.name === 'Insights'
                  ? 'insights'
                  : 'settings';
          return <AppIcon name={icon} color={color} size={21} />;
        },
      })}>
      <Tab.Screen name="Live" component={LiveScreen} />
      <Tab.Screen name="Apps" component={AppsScreen} />
      <Tab.Screen name="Insights" component={InsightsScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const {palette, isDark} = useTheme();
  const isLocked = useLockStore(s => s.isLocked);

  if (isLocked) {
    return <LockScreen />;
  }

  const baseTheme = isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      background: palette.bg,
      card: palette.bgElevated,
      border: palette.border,
      text: palette.textPrimary,
      primary: palette.accent,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{headerShown: false}}>
        <Stack.Screen name="Tabs" component={MainTabs} />
        <Stack.Screen name="RequestDetail" component={RequestDetailScreen} />
        <Stack.Screen
          name="VpnDisclosure"
          component={VpnDisclosureScreen}
          options={{presentation: 'modal'}}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

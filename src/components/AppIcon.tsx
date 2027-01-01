import React from 'react';
import Svg, {Circle, Path, Rect} from 'react-native-svg';

export type IconName =
  | 'live'
  | 'apps'
  | 'insights'
  | 'settings'
  | 'play'
  | 'stop'
  | 'search'
  | 'filter'
  | 'lock'
  | 'unlock'
  | 'eye'
  | 'eyeOff'
  | 'shield'
  | 'warning'
  | 'error'
  | 'copy'
  | 'check'
  | 'close'
  | 'back'
  | 'trash'
  | 'download'
  | 'chevronRight'
  | 'chevronDown'
  | 'fingerprint';

interface Props {
  name: IconName;
  color: string;
  size?: number;
}

export function AppIcon({name, color, size = 20}: Props) {
  const sw = 1.9;
  switch (name) {
    case 'live':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M3 12h4l2.5-6 4 12 2.5-6H21" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'apps':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="4" y="4" width="6.5" height="6.5" rx="1.5" stroke={color} strokeWidth={sw} />
          <Rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" stroke={color} strokeWidth={sw} />
          <Rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" stroke={color} strokeWidth={sw} />
          <Rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" stroke={color} strokeWidth={sw} />
        </Svg>
      );
    case 'insights':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M5 19V11M12 19V5M19 19v-8" stroke={color} strokeWidth={sw + 0.2} strokeLinecap="round" />
        </Svg>
      );
    case 'settings':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="3.2" stroke={color} strokeWidth={sw} />
          <Path
            d="M12 2.8v2.4M12 18.8v2.4M4.8 6l1.7 1.7M17.5 16.3l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.8 18l1.7-1.7M17.5 7.7l1.7-1.7"
            stroke={color}
            strokeWidth={sw}
            strokeLinecap="round"
          />
        </Svg>
      );
    case 'play':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M7 5.5l12 6.5-12 6.5V5.5z" fill={color} />
        </Svg>
      );
    case 'stop':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="6" y="6" width="12" height="12" rx="2" fill={color} />
        </Svg>
      );
    case 'search':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="11" cy="11" r="6.5" stroke={color} strokeWidth={sw} />
          <Path d="M16 16l4.2 4.2" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      );
    case 'filter':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M4 6h16l-6 7v5l-4 2v-7L4 6z" stroke={color} strokeWidth={sw} strokeLinejoin="round" />
        </Svg>
      );
    case 'lock':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="5" y="11" width="14" height="9" rx="2" stroke={color} strokeWidth={sw} />
          <Path d="M8 11V8a4 4 0 018 0v3" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      );
    case 'unlock':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="5" y="11" width="14" height="9" rx="2" stroke={color} strokeWidth={sw} />
          <Path d="M8 11V8a4 4 0 017.5-2" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      );
    case 'eye':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M2.5 12s3.8-6 9.5-6 9.5 6 9.5 6-3.8 6-9.5 6-9.5-6-9.5-6z" stroke={color} strokeWidth={sw} />
          <Circle cx="12" cy="12" r="2.6" stroke={color} strokeWidth={sw} />
        </Svg>
      );
    case 'eyeOff':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M3 3l18 18M10.5 10.5a2.6 2.6 0 003 3M6.2 6.8C4 8.5 2.5 12 2.5 12s3.8 6 9.5 6c1.8 0 3.4-.5 4.8-1.2M14.2 6.4A9 9 0 0121.5 12s-1 1.9-2.8 3.5" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      );
    case 'shield':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 3l7.5 3v5.5c0 4.6-3.1 8.4-7.5 9.8-4.4-1.4-7.5-5.2-7.5-9.8V6L12 3z" stroke={color} strokeWidth={sw} strokeLinejoin="round" />
          <Path d="M8.8 12.2l2.1 2.1 4.4-4.5" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'warning':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 3.5L21 19.5H3L12 3.5z" stroke={color} strokeWidth={sw} strokeLinejoin="round" />
          <Path d="M12 9.5v4.5M12 16.8v.4" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      );
    case 'error':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx="12" cy="12" r="8.5" stroke={color} strokeWidth={sw} />
          <Path d="M9 9l6 6M15 9l-6 6" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      );
    case 'copy':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x="8.5" y="8.5" width="11" height="11" rx="2" stroke={color} strokeWidth={sw} />
          <Path d="M15.5 8.5V6.5a2 2 0 00-2-2h-7a2 2 0 00-2 2v7a2 2 0 002 2h2" stroke={color} strokeWidth={sw} />
        </Svg>
      );
    case 'check':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth={sw + 0.2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'close':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6 6l12 12M18 6L6 18" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      );
    case 'back':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M15 5l-7 7 7 7" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'trash':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'download':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'chevronRight':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M9.5 6l6 6-6 6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'chevronDown':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6 9.5l6 6 6-6" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'fingerprint':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 3a9 9 0 00-7.5 4M12 3a9 9 0 017.5 4M7 11a5 5 0 0110 0v3c0 2.8-.6 5.2-1.8 7M12 9v5c0 2.4-.5 4.6-1.5 6.5M9.5 11.5v2c0 2.2-.4 4.2-1.2 6" stroke={color} strokeWidth={sw} strokeLinecap="round" />
        </Svg>
      );
  }
}

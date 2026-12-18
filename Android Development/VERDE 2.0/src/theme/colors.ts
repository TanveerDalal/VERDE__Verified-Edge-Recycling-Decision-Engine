// Two palettes, one brand. Every colour used in the app comes from here,
// so switching theme in Settings changes the whole app at once.

import type { BinId } from '../logic/waste';

export interface Palette {
  isDark: boolean;
  bg: string; // screen background
  surface: string; // cards
  surfaceAlt: string; // chips, inputs
  border: string;
  text: string;
  textMuted: string;
  accent: string; // Verde green (buttons, active tab)
  onAccent: string; // text on the green
  accentSoft: string; // tinted green background
  danger: string;
  warning: string;
  userBubble: string;
  onUserBubble: string;
  assistantBubble: string;
  onAssistantBubble: string;
}

export const DARK: Palette = {
  isDark: true,
  bg: '#0D1C16',
  surface: '#14271E',
  surfaceAlt: '#1B3226',
  border: '#274435',
  text: '#EAF5EE',
  textMuted: '#A9C2B5',
  accent: '#34D168',
  onAccent: '#06301A',
  accentSoft: '#12351F',
  danger: '#FF9A90',
  warning: '#F5B544',
  userBubble: '#34D168',
  onUserBubble: '#06301A',
  assistantBubble: '#1B3226',
  onAssistantBubble: '#EAF5EE',
};

export const LIGHT: Palette = {
  isDark: false,
  bg: '#F4FAF6',
  surface: '#FFFFFF',
  surfaceAlt: '#E7F2EA',
  border: '#CFE3D6',
  text: '#0F2A1C',
  textMuted: '#4B6657',
  accent: '#16A34A',
  onAccent: '#FFFFFF',
  accentSoft: '#DDF3E5',
  danger: '#B3261E',
  warning: '#9A6200',
  userBubble: '#16A34A',
  onUserBubble: '#FFFFFF',
  assistantBubble: '#E7F2EA',
  onAssistantBubble: '#0F2A1C',
};

// One colour per bin, used everywhere. The light theme uses slightly deeper tones
// so the colour still stands out on a white card.
const BIN_DARK: Record<BinId, string> = {
  recycling: '#7DBBFF',
  glass: '#4FD1C5',
  food: '#34D168',
  special: '#FF8A65',
  textile: '#B48CFF',
  general: '#B4BFB9',
};

const BIN_LIGHT: Record<BinId, string> = {
  recycling: '#2F7FD6',
  glass: '#0F9488',
  food: '#16A34A',
  special: '#E0562B',
  textile: '#8A5BE0',
  general: '#7A8A82',
};

export function binColour(bin: BinId, palette: Palette): string {
  return (palette.isDark ? BIN_DARK : BIN_LIGHT)[bin];
}
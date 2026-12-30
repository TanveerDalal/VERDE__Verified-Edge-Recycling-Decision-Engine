// The five tabs in the bottom bar, in order: Home, Map, Shop, Bin days, Profile (Shop sits in the middle).
// Every other screen lives in the same navigator but isn't listed; while one of them is showing, the tab it belongs
// to stays lit. Kept here, away from React, so a test can check the order and that nothing points at a missing tab.

export interface TabInfo {
  name: string;
  label: string;
  icon: 'home' | 'map' | 'shop' | 'cal' | 'user';
}

export const TABS: TabInfo[] = [
  { name: 'Home', label: 'Home', icon: 'home' },
  { name: 'Map', label: 'Map', icon: 'map' },
  { name: 'Shop', label: 'Shop', icon: 'shop' },
  { name: 'BinDays', label: 'Bin days', icon: 'cal' },
  { name: 'Profile', label: 'Profile', icon: 'user' },
];

export const BELONGS_TO: Record<string, string> = {
  Scan: 'Home',
  Ask: 'Home',
  Account: 'Profile',
  Settings: 'Profile',
  History: 'Profile',
  ScanDetail: 'Profile',
  Score: 'Profile',
  Help: 'Profile',
  Report: 'Profile',
  Feedback: 'Profile',
  Example: 'Profile',
  Info: 'Profile',
  MyDevices: 'Profile',
  AddDevice: 'Profile',
  Device: 'Profile',
};

/** Which tab should look selected while this screen is showing. */
export function litTab(screen: string): string {
  return BELONGS_TO[screen] ?? screen;
}

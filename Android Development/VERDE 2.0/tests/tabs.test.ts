import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BELONGS_TO, litTab, TABS } from '../src/logic/tabs';

test('the bottom bar has five tabs with Shop in the middle', () => {
  assert.deepEqual(TABS.map((t) => t.name), ['Home', 'Map', 'Shop', 'BinDays', 'Profile']);
  assert.equal(TABS[Math.floor(TABS.length / 2)].name, 'Shop');
  assert.deepEqual(TABS.map((t) => t.label), ['Home', 'Map', 'Shop', 'Bin days', 'Profile']);
});

test('tab names are unique and every "belongs to" points at a real tab', () => {
  const names = TABS.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const [screen, tab] of Object.entries(BELONGS_TO)) {
    assert.ok(names.includes(tab), `${screen} points at missing tab ${tab}`);
    assert.ok(!names.includes(screen), `${screen} is a tab, so it should not belong to another one`);
  }
});

test('the right tab stays lit for pages opened from another tab', () => {
  assert.equal(litTab('Ask'), 'Home');
  assert.equal(litTab('Scan'), 'Home');
  assert.equal(litTab('Settings'), 'Profile');
  assert.equal(litTab('Shop'), 'Shop');
  assert.equal(litTab('BinDays'), 'BinDays');
});

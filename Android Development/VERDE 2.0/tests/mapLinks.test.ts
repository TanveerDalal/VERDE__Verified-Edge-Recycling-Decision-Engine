import assert from 'node:assert/strict';
import test from 'node:test';
import {
  homeBinNote,
  homeBinNoteForQuestion,
  mapCardLabel,
  mapOptionForClass,
  mapOptionForItem,
  mapOptionForQuestion,
  OPEN_MAP_CHIP,
} from '../src/logic/mapLinks';
import { CLASS_ORDER } from '../src/logic/waste';
import { ITEMS } from '../src/logic/knowledge';

test('only glass, textile and battery classes get a map option', () => {
  const got = CLASS_ORDER.filter((id) => mapOptionForClass(id) !== null);
  assert.deepEqual(got, ['glass', 'textile', 'special']);
});

test('each class names what it finds and picks the matching chip', () => {
  assert.deepEqual(mapOptionForClass('glass'), { chip: 'glass', title: 'Nearest glass banks', bin: 'glass' });
  assert.deepEqual(mapOptionForClass('textile'), { chip: 'textiles', title: 'Nearest textile banks', bin: 'textile' });
  assert.deepEqual(mapOptionForClass('special'), { chip: 'batteries', title: 'Nearest battery drop-offs', bin: 'special' });
});

test('food, garden, general, paper, plastic and metal have no map option', () => {
  for (const id of ['food_garden', 'general', 'paper_card', 'plastic', 'metal'] as const) {
    assert.equal(mapOptionForClass(id), null, id);
  }
});

test('every item id used for a map option exists in the checked facts', () => {
  const ids = new Set(ITEMS.map((i) => i.id));
  for (const id of ['glass_container', 'textiles', 'batteries']) assert.ok(ids.has(id), id);
});

test('items that share the special bin but are not batteries get no card', () => {
  for (const id of ['paint', 'medicines', 'light_bulbs', 'bulky', 'soft_plastic', 'cooking_oil', 'electricals', 'vapes']) {
    assert.equal(mapOptionForItem(id), null, id);
  }
});

test('questions about glass, clothes and batteries get a card', () => {
  assert.equal(mapOptionForQuestion('Where does glass go?')?.chip, 'glass');
  assert.equal(mapOptionForQuestion('What do I do with old clothes?')?.chip, 'textiles');
  assert.equal(mapOptionForQuestion('where can I take batteries')?.chip, 'batteries');
  assert.equal(mapOptionForQuestion('Where does glass bottles go')?.chip, 'glass');
});

test('questions about other things, or nothing known, get no card', () => {
  assert.equal(mapOptionForQuestion('Where does a pizza box go?'), null);
  assert.equal(mapOptionForQuestion('hello'), null);
  assert.equal(mapOptionForQuestion(''), null);
  assert.equal(mapOptionForQuestion('Where does paint go?'), null);
});

test('the Open map chip turns every bin type on', () => {
  assert.equal(OPEN_MAP_CHIP, 'recycling');
});

test('the card reads as one button with its title', () => {
  assert.equal(mapCardLabel(mapOptionForClass('glass')!), 'Nearest glass banks. Opens the map.');
});

test('mixed recycling, food and general waste get a "no trip needed" line, the rest do not', () => {
  assert.equal(homeBinNote('recycling'), 'No trip needed. This goes in your mixed recycling bin at home.');
  assert.equal(homeBinNote('food'), 'No trip needed. This goes in your food or garden bin at home.');
  assert.equal(homeBinNote('general'), 'No trip needed. This goes in your general waste bin at home.');
  for (const b of ['glass', 'textile', 'special'] as const) assert.equal(homeBinNote(b), null, b);
});

test('a question about a home-bin item gets the line, and never together with a map card', () => {
  assert.match(homeBinNoteForQuestion('Where does a pizza box go?') ?? '', /at home/);
  assert.equal(homeBinNoteForQuestion('Where does glass go?'), null);
  assert.equal(homeBinNoteForQuestion('hello'), null);
  for (const q of ['Where does glass go?', 'old clothes', 'batteries', 'pizza box', 'newspaper', 'tin can', 'banana peel']) {
    assert.ok(!(mapOptionForQuestion(q) && homeBinNoteForQuestion(q)), q);
  }
});

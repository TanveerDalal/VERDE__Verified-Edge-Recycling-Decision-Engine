import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canSave,
  clampText,
  counterText,
  hasRatings,
  KINDS,
  kindLabel,
  MAX_FEEDBACK_CHARS,
  notePreview,
  noteParts,
  noteTag,
  PARTS,
  partsLabel,
  ratingRows,
  ratingsToSave,
  togglePart,
  partLabel,
  ratingLabel,
  RATING_PARTS,
  ratingsLine,
  removeFeedback,
  setRating,
  shareText,
} from '../src/logic/feedback';
import { addNote, makeFeedback, MAX_NOTES, sanitizeActivity } from '../src/logic/history';

const at = new Date(2026, 11, 30, 16, 5).getTime();
const now = new Date(2026, 11, 30, 18, 0).getTime();

test('kinds and parts have unique ids and labels', () => {
  for (const list of [KINDS, PARTS]) {
    assert.equal(new Set(list.map((o) => o.id)).size, list.length);
    assert.equal(new Set(list.map((o) => o.label)).size, list.length);
  }
  assert.deepEqual(KINDS.map((k) => k.label), ['Idea', 'Something is wrong', 'Something I like', 'Other']);
});

test('old notes with no kind, and unknown kinds, show as Other', () => {
  assert.equal(kindLabel(undefined), 'Other');
  assert.equal(kindLabel('zzz'), 'Other');
  assert.equal(kindLabel('problem'), 'Something is wrong');
  assert.equal(partLabel(undefined), null);
  assert.equal(partLabel('map'), 'Map');
});

test('the tag shows kind and part, or just the kind', () => {
  assert.equal(noteTag({ kind: 'idea', parts: ['map'] }), 'Idea · Map');
  assert.equal(noteTag({ kind: 'idea', parts: ['map', 'scan'] }), 'Idea · Scan, Map');
  assert.equal(noteTag({ kind: 'idea', part: 'map' }), 'Idea · Map');
  assert.equal(noteTag({ kind: 'like' }), 'Something I like');
  assert.equal(noteTag({}), 'Other');
});

test('text is cut at 500 characters and the counter says so', () => {
  const long = 'a'.repeat(MAX_FEEDBACK_CHARS + 40);
  assert.equal(clampText(long).length, MAX_FEEDBACK_CHARS);
  assert.equal(clampText('short'), 'short');
  assert.equal(counterText('hello'), '5 / 500');
});

test('save needs some real text', () => {
  assert.equal(canSave(''), false);
  assert.equal(canSave('   \n '), false);
  assert.equal(canSave('Add dark mode'), true);
  assert.equal(canSave('a'.repeat(MAX_FEEDBACK_CHARS + 1)), false);
  assert.equal(canSave('a'.repeat(MAX_FEEDBACK_CHARS)), true);
});

test('a new note keeps kind and part, trims the text, and leaves them out when not given', () => {
  const n = makeFeedback('  Great app  ', at, 'like', ['scan']);
  assert.equal(n.text, 'Great app');
  assert.equal(n.kind, 'like');
  assert.deepEqual(n.parts, ['scan']);
  const plain = makeFeedback('Hi', at);
  assert.equal('kind' in plain, false);
  assert.equal('parts' in plain, false);
});

test('the preview is one line and about 80 characters', () => {
  assert.equal(notePreview('one\n\ntwo   three'), 'one two three');
  const p = notePreview('word '.repeat(40));
  assert.ok(p.length <= 80);
  assert.ok(p.endsWith('...'));
});

test('share text is plain, has the kind, part and date, and nothing else about the phone', () => {
  const n = makeFeedback('The map is slow on my phone.', at, 'problem', ['map']);
  const text = shareText(n, now);
  assert.equal(text, ['VERDE feedback', 'Kind: Something is wrong', 'Part: Map', 'Saved: Today 16:05', '', 'The map is slow on my phone.'].join('\n'));
  const noPart = shareText(makeFeedback('Nice', at, 'like'), now);
  assert.ok(!noPart.includes('Part:'));
});

test('deleting removes only that note', () => {
  const a = makeFeedback('A', at, 'idea');
  const b = makeFeedback('B', at + 1, 'like');
  const list = addNote(addNote([], a), b);
  assert.deepEqual(removeFeedback(list, a.id).map((n) => n.text), ['B']);
  assert.equal(removeFeedback(list, 'nope').length, 2);
});

test('saved notes from before kinds still load, and bad kind values are dropped', () => {
  const act = sanitizeActivity({
    feedback: [
      { id: 'old', at: 5, text: 'Old note' },
      { id: 'new', at: 6, text: 'New', kind: 'idea', part: 'map' },
      { id: 'bad', at: 7, text: 'Bad', kind: 42, part: null },
      { id: 'nope' },
    ],
  });
  assert.equal(act.feedback.length, 3);
  assert.equal(act.feedback[0].kind, undefined);
  assert.equal(noteTag(act.feedback[0]), 'Other');
  assert.equal(act.feedback[1].part, 'map');
  assert.deepEqual(noteParts(act.feedback[1]), ['map']);
  assert.equal(act.feedback[2].kind, undefined);
});

test('the list never holds more than the note limit', () => {
  let list: ReturnType<typeof makeFeedback>[] = [];
  for (let i = 0; i < MAX_NOTES + 5; i++) list = addNote(list, makeFeedback(`n${i}`, at + i));
  assert.equal(list.length, MAX_NOTES);
  assert.equal(list[0].text, `n${MAX_NOTES + 4}`);
});

test('each part except Other gets its own rating row', () => {
  assert.deepEqual(RATING_PARTS.map((p) => p.label), ['Scan', 'Ask Verde', 'Map', 'Bin days', 'Shop and devices']);
});

test('tapping a star sets that part, another star changes it, the same star clears it', () => {
  let r = setRating({}, 'scan', 8);
  assert.deepEqual(r, { scan: 8 });
  r = setRating(r, 'map', 6);
  assert.deepEqual(r, { scan: 8, map: 6 });
  r = setRating(r, 'scan', 5);
  assert.deepEqual(r, { scan: 5, map: 6 });
  r = setRating(r, 'scan', 5);
  assert.deepEqual(r, { map: 6 });
});

test('bad ratings are ignored and the old object is not changed', () => {
  const start = { scan: 3 };
  assert.deepEqual(setRating(start, 'scan', 0), start);
  assert.deepEqual(setRating(start, 'scan', 11), start);
  assert.deepEqual(setRating(start, 'scan', 4.5), start);
  assert.deepEqual(setRating(start, 'other', 5), start);
  assert.deepEqual(setRating(start, 'nope', 5), start);
  setRating(start, 'scan', 9);
  assert.deepEqual(start, { scan: 3 });
});

test('rating labels', () => {
  assert.equal(ratingLabel(7), '7/10');
  assert.equal(ratingLabel(10), '10/10');
  assert.equal(ratingLabel(undefined), 'Not rated');
});

test('a note can be saved with only ratings, only text, or both, but not with nothing', () => {
  assert.equal(canSave('', {}), false);
  assert.equal(canSave('  ', {}), false);
  assert.equal(canSave('', { map: 6 }), true);
  assert.equal(canSave('Nice', {}), true);
  assert.equal(canSave('Nice', { map: 6 }), true);
  assert.equal(canSave('a'.repeat(MAX_FEEDBACK_CHARS + 1), { map: 6 }), false);
  assert.equal(hasRatings({}), false);
  assert.equal(hasRatings({ scan: 1 }), true);
  assert.equal(hasRatings(undefined), false);
});

test('the ratings line follows the screen order and skips unrated parts', () => {
  assert.equal(ratingsLine({ ratings: { map: 6, scan: 8 } }), 'Scan 8 · Map 6');
  assert.equal(ratingsLine({ ratings: {} }), null);
  assert.equal(ratingsLine({}), null);
});

test('a note with only ratings has an empty text, a clear preview and a share text without a blank body', () => {
  const n = makeFeedback('   ', at, 'other', ['scan', 'shop'], { scan: 8, shop: 4 });
  assert.equal(n.text, '');
  assert.deepEqual(n.ratings, { scan: 8, shop: 4 });
  assert.equal(notePreview(n.text), 'No written note');
  assert.equal(
    shareText(n, now),
    ['VERDE feedback', 'Kind: Other', 'Parts: Scan, Shop and devices', 'Saved: Today 16:05', 'Ratings: Scan 8/10, Shop and devices 4/10'].join('\n'),
  );
});

test('share text lists ratings before the note, only for rated parts', () => {
  const n = makeFeedback('Map is slow.', at, 'problem', ['map', 'scan'], { map: 3, scan: 9 });
  assert.equal(
    shareText(n, now),
    ['VERDE feedback', 'Kind: Something is wrong', 'Parts: Scan, Map', 'Saved: Today 16:05', 'Ratings: Scan 9/10, Map 3/10', '', 'Map is slow.'].join('\n'),
  );
  assert.ok(!shareText(makeFeedback('Hi', at, 'like'), now).includes('Ratings'));
});

test('an empty ratings object is not saved on the note', () => {
  assert.equal('ratings' in makeFeedback('Hi', at, 'like', [], {}), false);
});

test('saved ratings are checked when they load: whole numbers 1 to 10 only', () => {
  const act = sanitizeActivity({
    feedback: [
      { id: 'a', at: 1, text: 'x', ratings: { scan: 8, map: 0, ask: 11, bindays: 2.5, shop: '7' } },
      { id: 'b', at: 2, text: 'y', ratings: 'junk' },
      { id: 'c', at: 3, text: 'z', ratings: { map: 11 } },
    ],
  });
  assert.deepEqual(act.feedback[0].ratings, { scan: 8 });
  assert.equal(act.feedback[1].ratings, undefined);
  assert.equal(act.feedback[2].ratings, undefined);
});

test('tapping part chips picks several parts, in screen order, and tapping again removes one', () => {
  let st = togglePart([], {}, 'map');
  st = togglePart(st.parts, st.ratings, 'scan');
  assert.deepEqual(st.parts, ['scan', 'map']);
  st = togglePart(st.parts, st.ratings, 'map');
  assert.deepEqual(st.parts, ['scan']);
  assert.deepEqual(togglePart(['scan'], {}, 'nope').parts, ['scan']);
  assert.equal(partsLabel(['map', 'scan']), 'Scan, Map');
  assert.equal(partsLabel([]), null);
});

test('removing a part also removes its rating, and the others keep theirs', () => {
  const st = togglePart(['scan', 'map'], { scan: 8, map: 6 }, 'map');
  assert.deepEqual(st.parts, ['scan']);
  assert.deepEqual(st.ratings, { scan: 8 });
});

test('a rating row shows only for picked parts, and Other never gets one', () => {
  assert.deepEqual(ratingRows([]).map((p) => p.id), []);
  assert.deepEqual(ratingRows(['other']).map((p) => p.id), []);
  assert.deepEqual(ratingRows(['map', 'other', 'scan']).map((p) => p.label), ['Scan', 'Map']);
});

test('only ratings for picked parts are saved', () => {
  assert.deepEqual(ratingsToSave(['scan'], { scan: 8, map: 6 }), { scan: 8 });
  assert.deepEqual(ratingsToSave([], { scan: 8 }), {});
  assert.deepEqual(ratingsToSave(['map'], {}), {});
  assert.equal(canSave('', ratingsToSave(['scan'], { scan: 8 })), true);
  assert.equal(canSave('', ratingsToSave(['scan'], {})), false);
});

test('notes with a single old part and notes with parts both read back', () => {
  assert.deepEqual(noteParts({ part: 'map' }), ['map']);
  assert.deepEqual(noteParts({ parts: ['map', 'scan', 'zzz'] }), ['scan', 'map']);
  assert.deepEqual(noteParts({}), []);
  const act = sanitizeActivity({ feedback: [{ id: 'a', at: 1, text: 'x', parts: ['scan', 'map'] }, { id: 'b', at: 2, text: 'y', parts: [3] }] });
  assert.deepEqual(act.feedback[0].parts, ['scan', 'map']);
  assert.equal(act.feedback[1].parts, undefined);
});

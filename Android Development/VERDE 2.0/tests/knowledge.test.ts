import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { ITEMS, builtInAnswer, factFor, findItem } from '../src/logic/knowledge';

const BIN_IDS = ['recycling', 'glass', 'food', 'special', 'textile', 'general'];

test('every knowledge item is complete and well formed', () => {
  assert.ok(ITEMS.length >= 70, 'the knowledge base should have 70+ items');
  for (const item of ITEMS) {
    assert.match(item.id, /^[a-z][a-z0-9_]*$/, `bad id ${item.id}`);
    assert.ok(item.name.trim().length > 2, `${item.id}: name`);
    assert.ok(BIN_IDS.includes(item.bin), `${item.id}: unknown bin ${item.bin}`);
    assert.ok(item.keys.length >= 1, `${item.id}: needs keys`);
    assert.ok(item.answer.length >= 60 && item.answer.length <= 700, `${item.id}: answer length ${item.answer.length}`);
    assert.ok(!/https?:\/\//.test(item.answer), `${item.id}: no links in answers`);
    assert.ok(/[.!]$/.test(item.answer.trim()), `${item.id}: answer should end with a full stop`);
    for (const key of item.keys) {
      assert.equal(key, key.toLowerCase().trim(), `${item.id}: key "${key}" must be lower case`);
      assert.match(key, /^[a-z -]+$/, `${item.id}: key "${key}" may only use letters, spaces and hyphens`);
    }
  }
});

test('ids are unique and no key phrase belongs to two items', () => {
  const ids = new Set<string>();
  const keys = new Map<string, string>();
  for (const item of ITEMS) {
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
    ids.add(item.id);
    for (const key of item.keys) {
      assert.ok(!keys.has(key), `"${key}" is in both ${keys.get(key)} and ${item.id}`);
      keys.set(key, item.id);
    }
  }
});

test('every key finds its own item (no key is hidden by a more specific key elsewhere)', () => {
  for (const item of ITEMS) {
    for (const key of item.keys) {
      assert.equal(findItem(key)?.id, item.id, `"${key}" should find ${item.id}`);
    }
  }
});

// Everyday questions people really ask, including the tricky ones where two items share a word.
const QUESTIONS: [string, string][] = [
  ['can I recycle a biscuit tin', 'metal_cans'],
  ['is a tin of beans recyclable', 'metal_cans'],
  ['where does cat food pouch go', 'soft_plastic'],
  ['what about a baby food pouch', 'soft_plastic'],
  ['sandwich bag', 'soft_plastic'],
  ['crisp packet', 'soft_plastic'],
  ['cat litter', 'pet_waste'],
  ['what do I do with dog poo bags', 'pet_waste'],
  ['dog food leftovers', 'food_waste'],
  ['tea bags', 'food_waste'],
  ['pizza box', 'pizza_box'],
  ['egg box', 'egg_box'],
  ['an egg', 'food_waste'],
  ['toothpaste tube', 'toothpaste_tube'],
  ['old toothbrush', 'toothbrush'],
  ['fairy lights', 'christmas_lights'],
  ['artificial christmas tree', 'artificial_tree'],
  ['real christmas tree', 'christmas_tree'],
  ['christmas cracker', 'christmas_cracker'],
  ['christmas cards', 'wrapping_paper'],
  ['wrapping paper', 'wrapping_paper'],
  ['baking paper', 'baking_paper'],
  ['greaseproof paper', 'baking_paper'],
  ['laminated paper', 'coated_paper'],
  ['photo paper', 'coated_paper'],
  ['padded envelope', 'padded_envelope'],
  ['envelope with a window', 'paper'],
  ['hand soap pump', 'soap_pump'],
  ['trigger spray bottle', 'spray_bottle'],
  ['shampoo bottle', 'plastic_bottle'],
  ['blister pack of tablets', 'blister_packs'],
  ['expired medicine', 'medicines'],
  ['black plastic tray', 'black_plastic'],
  ['ready meal tray', 'plastic_tubs'],
  ['yoghurt pot', 'plastic_tubs'],
  ['wine bottle', 'glass_container'],
  ['wine glass', 'glass_not'],
  ['perfume bottle', 'perfume_bottle'],
  ['gas bottle', 'gas_bottle'],
  ['camping gas canister', 'gas_bottle'],
  ['fire extinguisher', 'fire_extinguisher'],
  ['smoke alarm', 'smoke_alarm'],
  ['car tyre', 'tyres'],
  ['asbestos', 'asbestos'],
  ['bricks and rubble', 'rubble_soil'],
  ['garden soil', 'rubble_soil'],
  ['grass cuttings', 'garden_waste'],
  ['old DVDs', 'cd_dvd'],
  ['teddy bear', 'toys'],
  ['duvet', 'pillows_duvets'],
  ['pillow', 'pillows_duvets'],
  ['bed sheets', 'textiles'],
  ['old underwear', 'textiles'],
  ['face mask', 'gloves_masks'],
  ['rubber gloves', 'gloves_masks'],
  ['printer ink cartridge', 'ink_cartridges'],
  ['plastic plant pot', 'plant_pots'],
  ['frying pan', 'metal_scrap'],
  ['coat hanger', 'coat_hangers'],
  ['cigarette butts', 'cigarettes_ash'],
  ['barbecue ash', 'cigarettes_ash'],
  ['disposable razor', 'razors'],
  ['plastic bucket', 'hard_plastic'],
  ['drinking straws', 'straws_cutlery'],
  ['balloons', 'balloons'],
  ['candles', 'candles'],
  ['kitchen sponge', 'sponges'],
  ['wine cork', 'corks'],
  ['cotton buds', 'cotton_buds'],
  ['bin bags', 'black_bags'],
  ['compostable bags', 'compostable_bags'],
  ['toilet roll tube', 'cardboard'],
  ['hairdryer', 'electricals'],
  ['nail polish', 'paint'],
  ['paperback book', 'books'],
  ['batteries', 'batteries'],
  ['vape', 'vapes'],
  ['wet wipes', 'wipes'],
  ['nappy', 'nappies'],
];

test('everyday questions find the right item', () => {
  for (const [question, id] of QUESTIONS) {
    assert.equal(findItem(question)?.id, id, `"${question}" should find ${id}`);
  }
});

test('the Greater Cambridge differences are stated in the answers', () => {
  const answer = (id: string) => ITEMS.find((i) => i.id === id)!.answer;
  assert.match(answer('glass_container'), /Greater Cambridge.*blue bin/);
  assert.match(answer('soft_plastic'), /Greater Cambridge/);
  assert.match(answer('tissues'), /green bin/);
  assert.match(answer('black_bags'), /Never put your recycling in a black bag/);
  assert.match(answer('soap_pump'), /Greater Cambridge/);
});

test('safety warnings stay in the answers that need them', () => {
  const answer = (id: string) => ITEMS.find((i) => i.id === id)!.answer;
  assert.match(answer('batteries'), /never put batteries in any bin/i);
  assert.match(answer('gas_bottle'), /never put gas bottles/i);
  assert.match(answer('fire_extinguisher'), /never put it in a bin/i);
  assert.match(answer('asbestos'), /never put it in any bin/i);
  assert.match(answer('cotton_buds'), /never flush/i);
});

test('a question with a checked item gets the fact, and an unknown question is not guessed', () => {
  assert.match(factFor('where do I put a duvet')!, /^Duvets, pillows and cushions → Special collection point\./);
  assert.equal(factFor('how tall is the eiffel tower'), null);
  assert.match(builtInAnswer('how tall is the eiffel tower'), /not sure/i);
});

test('the Pi copy of the knowledge file is identical to the app copy', (t) => {
  const pi = resolve(process.cwd(), '..', '..', 'Pi', 'knowledge_uk.json');
  const app = resolve(process.cwd(), 'src', 'logic', 'knowledge.json');
  if (!existsSync(pi) || !existsSync(app)) {
    t.skip('run from the repo (VERDE 2.0 folder) to compare the two copies');
    return;
  }
  assert.equal(readFileSync(pi, 'utf8').replace(/\r\n/g, '\n'), readFileSync(app, 'utf8').replace(/\r\n/g, '\n'));
});

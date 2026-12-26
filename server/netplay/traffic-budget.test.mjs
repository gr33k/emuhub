import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TrafficBudget } from './traffic-budget.mjs';

test('traffic burst is bounded by both bytes and message count, then refills', () => {
  let time = 0; const budget = new TrafficBudget(() => time);
  assert.equal(budget.accept(16 * 1024 * 1024), true);
  assert.equal(budget.accept(1), false);
  time = 1000; assert.equal(budget.accept(16 * 1024 * 1024), true);
  const messages = new TrafficBudget(() => time);
  for (let n = 0; n < 1024; n++) assert.equal(messages.accept(0), true);
  assert.equal(messages.accept(0), false);
  time += 1000; assert.equal(messages.accept(1), true);
});

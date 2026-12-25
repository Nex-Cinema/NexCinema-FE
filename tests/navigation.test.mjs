import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjacentSeat } from '../src/utils/seatNavigation.js';

const seat = (row, column, width = 1, disabled = false) => ({ row, column, width, disabled });
const [a, b, c, left, right, pair] = [seat(1,1), seat(1,2,1,true), seat(1,4), seat(2,1), seat(2,4), seat(4,3,2)];
const room = [a,b,c,left,right,pair];

test('arrows jump closed positions and aisles, Home and End stay in the current row', () => {
  assert.equal(adjacentSeat('ArrowRight', a, room), c);
  assert.equal(adjacentSeat('ArrowLeft', c, room), a);
  assert.equal(adjacentSeat('Home', c, room), a);
  assert.equal(adjacentSeat('End', a, room), c);
  assert.equal(adjacentSeat('ArrowLeft', a, room), null);
});

test('vertical movement follows the nearest physical seat, including a double across an empty row', () => {
  assert.equal(adjacentSeat('ArrowDown', c, room), right);
  assert.equal(adjacentSeat('ArrowDown', right, room), pair);
  assert.equal(adjacentSeat('ArrowUp', pair, room), right);
  assert.equal(adjacentSeat('ArrowDown', pair, room), null);
  assert.equal(adjacentSeat('Tab', pair, room), null);
  assert.equal(adjacentSeat('Enter', pair, room), null);
});

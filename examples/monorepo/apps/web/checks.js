'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { priceWithTax } = require('../../packages/pricing');
test('checkout shows the price with tax', () => assert.equal(priceWithTax(100, 0.2), 120));

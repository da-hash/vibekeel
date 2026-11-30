'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { priceWithTax } = require('./index');
test('adds tax and rounds to cents', () => assert.equal(priceWithTax(9.99, 0.2), 11.99));
test('zero tax keeps the price', () => assert.equal(priceWithTax(10, 0), 10));

'use strict';
// Money in cents would be safer; kept simple for the example.
exports.priceWithTax = (amount, rate) => Math.round(amount * (1 + rate) * 100) / 100;

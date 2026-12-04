import { test } from 'node:test';
import assert from 'node:assert/strict';
import { watermarkLines } from '../public/js/ohlc-chart.js';

test('OHLC watermark: symbol and resolution like TradingView, name below, no exchange prefix', () => {
  assert.deepEqual(watermarkLines('AAPL', '1D', 'Apple Inc.'), ['AAPL, 1D', 'Apple Inc.']);
  assert.deepEqual(watermarkLines('US:MRNA', '1W'), ['MRNA, 1W']);
  assert.deepEqual(watermarkLines('YAHOO:^GSPC', '1h', '^GSPC'), ['^GSPC, 1h']);
  assert.deepEqual(watermarkLines('', ''), []);
});

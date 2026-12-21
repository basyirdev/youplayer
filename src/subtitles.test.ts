import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toVtt } from './subtitles.ts';

test('srt -> vtt', () => {
  const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nHalo\r\n\r\n2\r\n00:01:00,001 --> 00:01:02,000\r\nDunia\r\n';
  assert.equal(toVtt(srt), 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nHalo\n\n2\n00:01:00.001 --> 00:01:02.000\nDunia\n');
});

test('vtt tetap', () => {
  assert.equal(toVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nx'), 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nx\n');
});

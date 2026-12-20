import test from "node:test";
import assert from "node:assert/strict";
import { parseByteRange } from "../reel-routes.js";

test("parses a normal byte range", () => {
  assert.deepEqual(parseByteRange("bytes=10-19", 100), { start: 10, end: 19 });
});

test("clamps an open-ended range to the end of the video", () => {
  assert.deepEqual(parseByteRange("bytes=90-", 100), { start: 90, end: 99 });
});

test("supports suffix byte ranges", () => {
  assert.deepEqual(parseByteRange("bytes=-10", 100), { start: 90, end: 99 });
});

test("returns the full available range when suffix exceeds file size", () => {
  assert.deepEqual(parseByteRange("bytes=-500", 100), { start: 0, end: 99 });
});

test("rejects malformed, empty, reversed, and out-of-bounds ranges", () => {
  for (const range of ["bytes=-", "bytes=abc-def", "bytes=20-10", "bytes=100-"]) {
    assert.deepEqual(parseByteRange(range, 100), { invalid: true });
  }
});

test("returns null when the client does not request a range", () => {
  assert.equal(parseByteRange(undefined, 100), null);
});

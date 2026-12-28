const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");

// Load the browser game's puzzle functions up to the start of the renderer.
const source = readFileSync(join(__dirname, "..", "cube.js"), "utf8");
const renderer = source.indexOf("function roundedBox(");
assert.ok(renderer > 0, "Could not locate the puzzle logic in cube.js");
const { makePieces, turnPieces, isSolved } = runInNewContext(
  source.slice(0, renderer) + "\n({ makePieces, turnPieces, isSolved })"
);

const depths = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5];
// A rotation can produce negative zero. Both zeros represent the same position.
const snapshot = pieces => JSON.parse(JSON.stringify(pieces));

test("a new cube has 216 positions and 36 stickers per face", () => {
  const pieces = makePieces();
  assert.equal(pieces.length, 216);
  assert.equal(new Set(pieces.map(piece => piece.center.join())).size, 216);
  const counts = {};
  for (const piece of pieces) {
    for (const { faceName } of piece.stickers) {
      counts[faceName] = (counts[faceName] || 0) + 1;
    }
  }
  assert.deepEqual(counts, { F: 36, R: 36, U: 36, B: 36, L: 36, D: 36 });
  assert.ok(isSolved(pieces));
});

test("a clockwise front turn moves the top right corner down and turns its stickers", () => {
  const pieces = makePieces();
  const corner = pieces.find(piece => piece.center.every(value => value === 2.5));
  turnPieces(pieces, { axis: 2, depth: 2.5, step: -1 });
  assert.deepEqual(snapshot(corner.center), [2.5, -2.5, 2.5]);
  const top = corner.stickers.find(sticker => sticker.faceName === "U");
  assert.deepEqual(snapshot(top.basis[2]), [1, 0, 0]);
});

test("each of the 18 slices moves exactly 36 pieces and returns after four turns", () => {
  const start = snapshot(makePieces());
  for (const axis of [0, 1, 2]) {
    for (const depth of depths) {
      const pieces = makePieces();
      const move = { axis, depth, step: 1 };
      turnPieces(pieces, move);
      const moved = pieces.filter((piece, i) => piece.center.join() !== start[i].center.join());
      assert.equal(moved.length, 36);
      assert.ok(moved.every(piece => piece.center[axis] === depth));
      assert.equal(isSolved(pieces), false);
      for (let i = 0; i < 3; i++) turnPieces(pieces, move);
      assert.deepEqual(snapshot(pieces), start);
      assert.ok(isSolved(pieces));
    }
  }
});

test("rotating the entire cube keeps it solved", () => {
  const pieces = makePieces();
  for (const depth of depths) turnPieces(pieces, { axis: 1, depth, step: -1 });
  assert.ok(isSolved(pieces));
});

test("undoing a mix of inner and outer moves restores every sticker", () => {
  const pieces = makePieces();
  const start = snapshot(pieces);
  const moves = [
    { axis: 0, depth: -2.5, step: 1 },
    { axis: 2, depth: 0.5, step: -1 },
    { axis: 1, depth: -1.5, step: 1 },
    { axis: 0, depth: 2.5, step: -1 },
  ];
  for (const move of moves) turnPieces(pieces, move);
  assert.equal(isSolved(pieces), false);
  for (const move of moves.reverse()) turnPieces(pieces, { ...move, step: -move.step });
  assert.deepEqual(snapshot(pieces), start);
  assert.ok(isSolved(pieces));
});

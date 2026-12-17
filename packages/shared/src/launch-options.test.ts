import assert from "node:assert/strict";
import test from "node:test";
import { buildLaunchArgs, splitExtraArgs } from "./launch-options.js";

test("buildLaunchArgs: defaults to only -publiclobby", () => {
  assert.deepEqual(buildLaunchArgs(undefined), ["-publiclobby"]);
});

test("buildLaunchArgs: enableGamedataApi -> -enable-gamedata-api", () => {
  assert.deepEqual(buildLaunchArgs({ enableGamedataApi: true }), ["-publiclobby", "-enable-gamedata-api"]);
});

test("buildLaunchArgs: extraArgs appended verbatim as separate tokens", () => {
  assert.deepEqual(buildLaunchArgs({ publiclobby: false, extraArgs: "  -foo   -bar=1\n-baz " }), [
    "-foo",
    "-bar=1",
    "-baz",
  ]);
});

test("buildLaunchArgs: empty extraArgs adds nothing", () => {
  assert.deepEqual(buildLaunchArgs({ extraArgs: "" }), ["-publiclobby"]);
});

test("splitExtraArgs: splits on any whitespace and drops empties", () => {
  assert.deepEqual(splitExtraArgs(" a\tb  c "), ["a", "b", "c"]);
  assert.deepEqual(splitExtraArgs(""), []);
});

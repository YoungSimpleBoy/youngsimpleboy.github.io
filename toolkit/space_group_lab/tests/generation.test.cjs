/* Integration: the browser computes every group from generators, never stored orbits.
 * Run: node toolkit/space_group_lab/tests/generation.test.cjs
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = {window: {}};
vm.createContext(context);
for (const file of ['core/crystal.js', 'data/space-groups.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
}
const {CrystalMath: C, SpaceGroupAtlas: atlas} = context.window;
const keys = operations => Array.from(operations, C.key).sort();
const seed = [137/997, 271/997, 419/997];
const pointKeys = orbit => Array.from(orbit, record => C.pointKey(record.point)).sort();
let removedCount = 0;
for (const setting of atlas.settings) {
  const tag = `Hall ${setting.hallNumber} (${setting.full}, ${setting.choice})`;
  const generators = setting.generators.map(index => setting.operations[index]);
  const generated = C.closure(generators);
  assert.equal(generated.truncated, false, `${tag}: finite generated group`);
  assert.deepEqual(keys(generated), keys(setting.operations), `${tag}: runtime generator closure matches independent reference`);
  assert.equal(C.orbit(seed, generated).length, generated.length, `${tag}: generated general orbit`);
  assert.deepEqual(pointKeys(C.orbit(seed, generated)), pointKeys(C.orbit(seed, setting.operations)), `${tag}: orbits agree`);
  // Empty assembly retains only identity; it never falls back to full stored ops.
  assert.deepEqual(keys(C.closure([])), keys([C.identity()]), `${tag}: empty assembly`);
  const parentKeys = new Set(keys(generated));
  // The preset's metric remains valid while symmetry is removed; cell shape need
  // not jump when a generator is toggled off.
  const B = C.basis(generators);
  for (let omitted = 0; omitted < generators.length; omitted++) {
    const partial = generators.filter((_, index) => index !== omitted);
    const subgroup = C.closure(partial);
    assert.equal(subgroup.truncated, false, `${tag}: finite reduced assembly`);
    assert(subgroup.length < generated.length, `${tag}: each preset generator is indispensable`);
    assert.equal(generated.length % subgroup.length, 0, `${tag}: subgroup index is integral`);
    assert(subgroup.every(operation => parentKeys.has(C.key(operation))), `${tag}: subgroup inclusion`);
    assert(subgroup.every(operation => C.isMetricCompatible(operation, B)), `${tag}: retained parent metric`);
    const restored = C.closure(partial.concat(generators[omitted]));
    assert.deepEqual(keys(restored), keys(generated), `${tag}: adding generator reconstructs group`);
    removedCount++;
  }
}
console.log(`PASS: browser runtime generates all 530 Hall settings; ${removedCount} generator removals yield proper subgroups, preserve the parent metric and restore exactly.`);

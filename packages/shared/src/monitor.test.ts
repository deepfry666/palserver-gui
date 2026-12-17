import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PAL_BASE_CRAFT_SPEED,
  MONITOR_PASSIVE_EFFECTS,
  PASSIVE_WORK_SPEED_MODIFIERS,
  estimatePalCraftSpeed,
} from "./monitor.js";

test("monitor shared: estimatePalCraftSpeed computes base, souls (+3%/rank), and passives accurately", () => {
  // Vanilla baseline Pal (no passives, no souls)
  assert.equal(estimatePalCraftSpeed({}), DEFAULT_PAL_BASE_CRAFT_SPEED);

  // Anubis with CraftSpeed_down1 (Clumsy -10%)
  assert.equal(estimatePalCraftSpeed({ passives: ["ElementBoost_Earth_2_PAL", "CraftSpeed_down1"] }), 63);

  // Artisan (+50%) -> 105
  assert.equal(estimatePalCraftSpeed({ passives: ["CraftSpeed_up2"] }), 105);

  // Max endgame worker: Demon's Hand (+90%) + Remarkable Craftsmanship (+75%) + Artisan (+50%) + Work Slave (+30%) + 20 souls (+60%)
  // 70 * (1 + 0.60 + 0.90 + 0.75 + 0.50 + 0.30) = 70 * 4.05 = 283.5 -> 284
  assert.equal(
    estimatePalCraftSpeed({
      baseCraftSpeed: 70,
      soulRank: 20,
      passives: ["WorldTree_CraftSpeed", "CraftSpeed_up3", "CraftSpeed_up2", "PAL_CorporateSlave"],
    }),
    284,
  );

  // Negative passives floor at 10% multiplier (Musclehead -50% + Slacker -30% + Clumsy -10% + Hooligan -10% = -100% -> clamped to 0.1x)
  assert.equal(
    estimatePalCraftSpeed({
      passives: ["Noukin", "CraftSpeed_down2", "CraftSpeed_down1", "PAL_rude"],
    }),
    7,
  );

  // Every work speed passive has a corresponding multi-locale tooltip entry
  for (const id of Object.keys(PASSIVE_WORK_SPEED_MODIFIERS)) {
    const eff = MONITOR_PASSIVE_EFFECTS[id];
    assert.ok(eff, `Missing MONITOR_PASSIVE_EFFECTS entry for ${id}`);
    assert.ok(eff.zhTW && eff.zhCN && eff.en && eff.ja);
  }
});

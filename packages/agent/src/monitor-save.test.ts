import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Readable } from "node:stream";
import {
  buildMonitorSnapshot,
  classifyMapObject,
  classifyPalAction,
  computeLocalPosition,
  createLevelMonitorLoader,
  normalizeWorkHardType,
  normalizeWorkSuitability,
  parseMonitorLevelJsonFile,
  parseMonitorLevelJsonStream,
  type LiveMonitorState,
} from "./monitor-save.js";
import type { MonitorBridgeStatus, PdGuildDetail, PdGuildList } from "@palserver/shared";

const BASE_ID = "3c4461b1-4a40-5a6e-b05c-aab4e7420da7";
const GUILD_ID = "b08500ac-44d1-2a32-b7ea-02971d158a37";
const WORKER_CONT_ID = "11111111-2222-3333-4444-555555555555";
const GUILD_CHEST_CONT_ID = "99999999-8888-7777-6666-555555555555";

function makeItemContainer(id: string, slotNum: number, items: { id: string; count: number }[]) {
  return {
    key: { ID: { value: id } },
    value: {
      SlotNum: { value: slotNum },
      Slots: {
        value: {
          values: items.map((it, idx) => ({
            RawData: {
              value: {
                slot_index: idx,
                item: { static_id: it.id },
                count: it.count,
              },
            },
          })),
        },
      },
    },
  };
}

function makeMapObject(opts: {
  instanceId: string;
  mapObjectId: string;
  concreteType?: string;
  baseCampId?: string;
  x?: number;
  y?: number;
  z?: number;
  containerId?: string;
  workId?: string;
  concreteRaw?: Record<string, unknown>;
}) {
  const modules: unknown[] = [];
  if (opts.containerId) {
    modules.push({
      key: "EPalMapObjectConcreteModelModuleType::ItemContainer",
      value: { RawData: { value: { target_container_id: opts.containerId } } },
    });
  }
  if (opts.workId) {
    modules.push({
      key: "EPalMapObjectConcreteModelModuleType::Workee",
      value: { RawData: { value: { target_work_id: opts.workId } } },
    });
  }
  return {
    MapObjectId: { value: opts.mapObjectId },
    MapObjectInstanceId: { value: opts.instanceId },
    MapObjectConcreteInstanceId: { value: opts.instanceId },
    Model: {
      value: {
        RawData: {
          value: {
            instance_id: opts.instanceId,
            concrete_model_instance_id: opts.instanceId,
            base_camp_id_belong_to: opts.baseCampId ?? BASE_ID,
            initial_transform: {
              translation: { x: opts.x ?? 10000, y: opts.y ?? 20000, z: opts.z ?? 500 },
            },
          },
        },
      },
    },
    ConcreteModel: {
      value: {
        RawData: {
          value: {
            concrete_model_type: opts.concreteType ?? "",
            ...(opts.concreteRaw ?? {}),
          },
        },
        ModuleMap: { value: modules },
      },
    },
  };
}

function makeWorkerPal(opts: {
  instanceId: string;
  characterId: string;
  nickname?: string;
  level: number;
  slotIndex: number;
  san?: number;
  stomach?: number;
  maxStomach?: number;
  hungerType?: string;
  workerSick?: string;
  passives?: string[];
  craftSpeedBase?: number;
  rankCraftSpeed?: number;
  craftSpeeds?: [string, number][];
  suitabilityAddRanks?: [string, number][];
  disabledSuitabilities?: string[];
  friendshipPoint?: number;
  rank?: number;
  hpRaw?: number;
  maxHpRaw?: number;
}) {
  return {
    key: {
      PlayerUId: { value: "00000000-0000-0000-0000-000000000000" },
      InstanceId: { value: opts.instanceId },
    },
    value: {
      RawData: {
        value: {
          object: {
            SaveParameter: {
              value: {
                CharacterID: { value: opts.characterId },
                ...(opts.nickname ? { NickName: { value: opts.nickname } } : {}),
                Level: { value: { type: "None", value: opts.level } },
                Gender: { value: { type: "EPalGenderType", value: "EPalGenderType::Male" } },
                Rank: { value: { type: "None", value: opts.rank ?? 3 } },
                ...(opts.craftSpeedBase !== undefined ? { CraftSpeed: { value: opts.craftSpeedBase } } : {}),
                ...(opts.rankCraftSpeed !== undefined ? { Rank_CraftSpeed: { value: opts.rankCraftSpeed } } : {}),
                Hp: { value: { Value: { value: opts.hpRaw ?? 2500000 } } },
                MaxHP: { value: { Value: { value: opts.maxHpRaw ?? 3000000 } } },
                ...(opts.san !== undefined ? { SanityValue: { value: opts.san } } : {}),
                ...(opts.stomach !== undefined ? { FullStomach: { value: opts.stomach } } : {}),
                ...(opts.maxStomach !== undefined ? { MaxFullStomach: { value: opts.maxStomach } } : {}),
                ...(opts.hungerType ? { HungerType: { value: { value: opts.hungerType } } } : {}),
                ...(opts.workerSick ? { WorkerSick: { value: { value: opts.workerSick } } } : {}),
                ...(opts.friendshipPoint !== undefined ? { FriendshipPoint: { value: opts.friendshipPoint } } : {}),
                PassiveSkillList: { value: { values: opts.passives ?? [] } },
                CraftSpeeds: {
                  value: {
                    values: (opts.craftSpeeds ?? []).map(([suit, rank]) => ({
                      WorkSuitability: { value: { value: `EPalWorkSuitability::${suit}` } },
                      Rank: { value: rank },
                    })),
                  },
                },
                ...(opts.suitabilityAddRanks
                  ? {
                      GotWorkSuitabilityAddRankList: {
                        value: {
                          values: opts.suitabilityAddRanks.map(([suit, rank]) => ({
                            WorkSuitability: { value: { value: `EPalWorkSuitability::${suit}` } },
                            Rank: { value: rank },
                          })),
                        },
                      },
                    }
                  : {}),
                ...(opts.disabledSuitabilities
                  ? {
                      DisableWorkSuitabilityTypes: {
                        value: { values: opts.disabledSuitabilities.map((s) => `EPalWorkSuitability::${s}`) },
                      },
                    }
                  : {}),
                SlotId: {
                  value: {
                    ContainerId: { value: { ID: { value: WORKER_CONT_ID } } },
                    SlotIndex: { value: opts.slotIndex },
                  },
                },
              },
            },
          },
        },
      },
    },
  };
}

function buildRealisticLevelJson(): string {
  const containers: unknown[] = [];
  const mapObjects: unknown[] = [];

  // 16 base ItemChest* containers with overlapping items to verify aggregation
  for (let i = 1; i <= 16; i++) {
    const cid = `aaaa0000-0000-0000-0000-${String(i).padStart(12, "0")}`;
    const mid = `bbbb0000-0000-0000-0000-${String(i).padStart(12, "0")}`;
    const chestItems =
      i <= 8
        ? [
            { id: "Ore", count: 500 },
            { id: "Wood", count: 250 },
          ]
        : [
            { id: "Stone", count: 1000 },
            { id: "Wood", count: 100 },
          ];
    containers.push(makeItemContainer(cid, 24, chestItems));
    mapObjects.push(
      makeMapObject({
        instanceId: mid,
        mapObjectId: i % 2 === 0 ? "ItemChest_03" : "ItemChest_02",
        x: 10000 + i * 20,
        y: 20000 - i * 15,
        containerId: cid,
      }),
    );
  }

  // Feed box, empty Medicine box, StonePit (9999 full), OreMining, Stove, Generator, Incubator, Breeding, Expedition, Lab, Beds, HotSprings, Monitoring Stand
  const feedContId = "cccc0000-0000-0000-0000-000000000001";
  const medContId = "cccc0000-0000-0000-0000-000000000002";
  const stoneContId = "cccc0000-0000-0000-0000-000000000003";
  const oreContId = "cccc0000-0000-0000-0000-000000000004";
  const breedContId = "cccc0000-0000-0000-0000-000000000005";

  containers.push(
    makeItemContainer(feedContId, 6, [
      { id: "Salad", count: 120 },
      { id: "BakedBerries", count: 45 },
    ]),
    makeItemContainer(medContId, 6, []), // empty medicine box -> critical alert!
    makeItemContainer(stoneContId, 1, [{ id: "Stone", count: 9999 }]), // 9999 full!
    makeItemContainer(oreContId, 1, [{ id: "Ore", count: 4200 }]),
    makeItemContainer(breedContId, 4, [{ id: "Cake", count: 18 }]),
    makeItemContainer(GUILD_CHEST_CONT_ID, 54, [{ id: "PalFluid", count: 300 }]),
  );

  const stonePitId = "dddd0000-0000-0000-0000-000000000001";
  const stoneWorkId = "eeee0000-0000-0000-0000-000000000001";
  const labId = "dddd0000-0000-0000-0000-000000000010";
  const labWorkId = "eeee0000-0000-0000-0000-000000000010";
  const anubisId = "ffff0000-0000-0000-0000-000000000001";
  const jormId = "ffff0000-0000-0000-0000-000000000002";

  mapObjects.push(
    makeMapObject({ instanceId: "dddd0000-0000-0000-0000-000000000099", mapObjectId: "PalBoxV2", x: 10000, y: 20000 }),
    makeMapObject({ instanceId: "dddd0000-0000-0000-0000-000000000098", mapObjectId: "BaseCampWorkHard", x: 10100, y: 20100 }),
    makeMapObject({ instanceId: "dddd0000-0000-0000-0000-000000000002", mapObjectId: "PalFoodBox", containerId: feedContId }),
    makeMapObject({ instanceId: "dddd0000-0000-0000-0000-000000000003", mapObjectId: "MedicineBox", containerId: medContId }),
    makeMapObject({ instanceId: stonePitId, mapObjectId: "StonePit", containerId: stoneContId, workId: stoneWorkId }),
    makeMapObject({ instanceId: "dddd0000-0000-0000-0000-000000000004", mapObjectId: "OreMining", containerId: oreContId }),
    makeMapObject({
      instanceId: "dddd0000-0000-0000-0000-000000000005",
      mapObjectId: "ElectricKitchen",
      concreteRaw: { current_recipe_id: "Salad", requested_product_num: 100, remain_product_num: 25 },
    }),
    makeMapObject({
      instanceId: "dddd0000-0000-0000-0000-000000000006",
      mapObjectId: "ElectricGenerator",
      concreteRaw: { stored_energy_amount: 85, max_energy_storage: 100 },
    }),
    makeMapObject({
      instanceId: "dddd0000-0000-0000-0000-000000000007",
      mapObjectId: "HatchingPalEgg",
      concreteRaw: { hatched_egg_item_id: "PalEgg_Dragon_03", remain_time: 0, current_pal_egg_temp_diff: 0 },
    }),
    makeMapObject({
      instanceId: "dddd0000-0000-0000-0000-000000000008",
      mapObjectId: "BreedingFarm",
      containerId: breedContId,
      concreteRaw: { breed_progress: 0.65, spawned_egg_instance_ids: ["egg1", "egg2"] },
    }),
    makeMapObject({
      instanceId: "dddd0000-0000-0000-0000-000000000009",
      mapObjectId: "ExpeditionBase",
      concreteRaw: { mission_id: "Cave_Forest", remain_time: 600, required_time: 1200, state: "InProgress" },
    }),
    makeMapObject({
      instanceId: labId,
      mapObjectId: "Lab",
      workId: labWorkId,
      concreteRaw: { work_amount: 1000, required_work_amount: 1000 },
    }),
    makeMapObject({ instanceId: "dddd0000-0000-0000-0000-000000000011", mapObjectId: "LargePalBed" }),
    makeMapObject({ instanceId: "dddd0000-0000-0000-0000-000000000012", mapObjectId: "HotSpring2" }),
    makeMapObject({ instanceId: "dddd0000-0000-0000-0000-000000000013", mapObjectId: "HotSpring" }),
  );

  // Deliberately place ItemContainerSaveData & CharacterSaveParameterMap BEFORE MapObjectSaveData & BaseCampSaveData
  // to verify order-independent 2-pass parsing!
  const doc = {
    properties: {
      worldSaveData: {
        value: {
          ItemContainerSaveData: { value: containers },
          CharacterSaveParameterMap: {
            value: [
              makeWorkerPal({
                instanceId: anubisId,
                characterId: "Anubis",
                nickname: "矿工老大",
                level: 55,
                slotIndex: 0,
                san: 88.5,
                stomach: 240,
                maxStomach: 300,
                hungerType: "EPalBaseCampWorkerHungerType::Default",
                passives: ["CraftSpeed_up2", "WorkSpeed_up1"],
                craftSpeeds: [
                  ["Handcraft", 4],
                  ["Mining", 3],
                  ["Transport", 2],
                ],
                disabledSuitabilities: ["Transport"],
                friendshipPoint: 450,
              }),
              makeWorkerPal({
                instanceId: jormId,
                characterId: "BOSS_Umihebi_Fire",
                level: 50,
                slotIndex: 1,
                san: 35,
                stomach: 20,
                maxStomach: 400,
                hungerType: "EPalBaseCampWorkerHungerType::Starvation",
                workerSick: "EPalBaseCampWorkerSickType::Depression",
                craftSpeeds: [["EmitFlame", 4]],
              }),
            ],
          },
          BaseCampSaveData: {
            value: [
              {
                key: BASE_ID,
                value: {
                  RawData: {
                    value: {
                      id: BASE_ID,
                      name: "主矿场",
                      state: 0,
                      area_range: 1500,
                      group_id_belong_to: GUILD_ID,
                      transform: { translation: { x: 10000, y: 20000, z: 500 } },
                    },
                  },
                  WorkerDirector: {
                    value: { RawData: { value: { container_id: WORKER_CONT_ID } } },
                  },
                  ModuleMap: {
                    value: [
                      {
                        key: "EPalBaseCampModuleType::PassiveEffect",
                        value: {
                          RawData: {
                            value: {
                              values: [{ type: 2, work_hard_type: "EPalBaseCampPassiveEffectWorkHardType::Hard" }],
                            },
                          },
                        },
                      },
                    ],
                  },
                },
              },
            ],
          },
          GroupSaveDataMap: {
            value: [
              {
                key: GUILD_ID,
                value: {
                  RawData: {
                    value: {
                      group_type: "EPalGroupType::Guild",
                      group_id: GUILD_ID,
                      guild_name: "帕鲁打工协会",
                      base_camp_level: 20,
                      base_ids: [BASE_ID],
                    },
                  },
                },
              },
            ],
          },
          GuildExtraSaveDataMap: {
            value: [
              {
                key: GUILD_ID,
                value: {
                  GuildItemStorage: { value: { RawData: { value: { container_id: GUILD_CHEST_CONT_ID } } } },
                  Lab: {
                    value: {
                      RawData: {
                        value: {
                          current_research_id: "Mining1_3",
                          research_info: [
                            { research_id: "Mining1", work_amount: 500 },
                            { research_id: "Mining1_3", work_amount: 1000 },
                          ],
                          complete_research_ids: ["Mining1"],
                        },
                      },
                    },
                  },
                },
              },
            ],
          },
          MapObjectSaveData: { value: { values: mapObjects } },
          WorkSaveData: {
            value: {
              values: [
                {
                  RawData: {
                    value: {
                      id: stoneWorkId,
                      base_camp_id_belong_to: BASE_ID,
                      owner_map_object_model_id: stonePitId,
                      work_type: "EPalWorkType::Mining",
                    },
                  },
                  WorkAssignMap: {
                    value: [
                      {
                        key: 0,
                        value: {
                          RawData: {
                            value: {
                              assigned_individual_id: { instance_id: anubisId },
                              fixed: true,
                              state: "Working",
                            },
                          },
                        },
                      },
                    ],
                  },
                },
                {
                  RawData: {
                    value: {
                      id: labWorkId,
                      base_camp_id_belong_to: BASE_ID,
                      owner_map_object_model_id: labId,
                      work_type: "EPalWorkType::Research",
                      work_amount: 1000,
                      required_work_amount: 1000,
                    },
                  },
                },
              ],
            },
          },
        },
      },
    },
  };
  return JSON.stringify(doc);
}

test("monitor-save: helpers normalize suitabilities, work-hard, actions, facilities, and 2D coordinates", () => {
  assert.equal(normalizeWorkSuitability("EPalWorkSuitability::Mining"), "Mining");
  assert.equal(normalizeWorkSuitability("WorkSuitability_ProduceMedicine"), "ProductMedicine");
  assert.equal(normalizeWorkSuitability("ProductMedicine"), "ProductMedicine");
  // Verified Palworld v1.1 EPalBaseCampPassiveEffectWorkHardType: 0=Easy, 1=Normal, 2=Hard, 3=VeryHard
  assert.equal(normalizeWorkHardType(0), "Normal");
  assert.equal(normalizeWorkHardType(1), "Normal");
  assert.equal(normalizeWorkHardType(2), "Hard");
  assert.equal(normalizeWorkHardType(3), "SuperHard");
  assert.equal(normalizeWorkHardType(4), null);
  assert.equal(normalizeWorkHardType("Easy"), "Normal");
  assert.equal(normalizeWorkHardType("EPalBaseCampPassiveEffectWorkHardType::Normal"), "Normal");
  assert.equal(normalizeWorkHardType("EPalBaseCampPassiveEffectWorkHardType::Hard"), "Hard");
  assert.equal(normalizeWorkHardType("EPalBaseCampPassiveEffectWorkHardType::VeryHard"), "SuperHard");
  assert.equal(normalizeWorkHardType("SuperHard"), "SuperHard");
  assert.equal(classifyPalAction("BP_AIAction_BaseCampWorker_Mining_C"), "mining");
  assert.equal(classifyPalAction("Action_HotSpring"), "spa");
  assert.equal(classifyPalAction("Hibernated (Mining)"), "hibernated");
  assert.equal(classifyPalAction("Hibernated"), "hibernated");

  // Verified live v1.1 MapObjectIds
  for (const miningId of ["StonePit", "CopperPit", "CopperPit2", "CoalPit", "SulfurPit", "QuartzPit", "CrystalPit", "SkyIslandOrePit"]) {
    const c = classifyMapObject(miningId);
    assert.equal(c.siteCategory, "mining", `${miningId} should classify as mining`);
    assert.equal(c.assignable, true);
  }
  for (const logId of ["StationDeforest", "StationDeforest2", "StationDeforest3", "WoodBench"]) {
    assert.equal(classifyMapObject(logId).siteCategory, "logging", `${logId} should classify as logging`);
  }
  assert.equal(classifyMapObject("CoolerPalFoodBox").category, "feed_box");
  assert.equal(classifyMapObject("PalFoodBox").category, "feed_box");
  assert.equal(classifyMapObject("Spa3").category, "hot_spring");
  assert.equal(classifyMapObject("Spa3").isHighGradeSpa, true);
  assert.equal(classifyMapObject("Ancient_Spa").category, "hot_spring");
  assert.equal(classifyMapObject("Ancient_Spa").isHighGradeSpa, true);
  assert.equal(classifyMapObject("AncientFarmBlock").siteCategory, "farming");
  assert.equal(classifyMapObject("Farm_SkillFruits").siteCategory, "farming");
  assert.equal(classifyMapObject("AncientMultiProduct").craftCategory, "crafting");
  assert.equal(classifyMapObject("AncientRelicRecycler").craftCategory, "crafting");
  assert.equal(classifyMapObject("HugeKitchen").craftCategory, "cooking");
  assert.equal(classifyMapObject("AncientCookingStove").craftCategory, "cooking");
  assert.equal(classifyMapObject("IceCrusher").requiredSuitability, "Cool");
  assert.equal(classifyMapObject("ItemChest_03").isWarehouseChest, true);
  assert.equal(classifyMapObject("GuildChest").isWarehouseChest, false);

  const pos = computeLocalPosition({ x: 1000, y: 2000, z: 0 }, 1500, { x: 1750, y: 2750, z: 10 });
  assert.equal(pos.normX, 0.5); // east (+Y)
  assert.equal(pos.normY, 0.5); // north (+X)
  assert.equal(pos.outOfBounds, false);

  const oob = computeLocalPosition({ x: 0, y: 0, z: 0 }, 1500, { x: 2000, y: 0, z: 0 });
  assert.equal(oob.outOfBounds, true);
  assert.equal(oob.stuckSuspected, true);
});

test("parseMonitorLevelJsonFile: two-pass extracts logistics, 9999 full sites, 16-chest warehouse, workers, and alerts", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "monitor-save-test-"));
  try {
    const jsonPath = path.join(tmp, "Level.sav.json");
    fs.writeFileSync(jsonPath, buildRealisticLevelJson(), "utf8");
    const parsed = await parseMonitorLevelJsonFile(jsonPath);

    assert.equal(parsed.camps.length, 1);
    const camp = parsed.camps[0];
    assert.equal(camp.id, BASE_ID);
    assert.equal(camp.name, "主矿场");
    assert.equal(camp.guildName, "帕鲁打工协会");
    assert.equal(camp.workHardType, "Hard");
    assert.equal(camp.level, 20);

    // 16 ItemChest* containers aggregated cleanly without double-counting GuildChest
    assert.equal(camp.warehouse.chestCount, 16);
    assert.equal(camp.warehouse.totalSlots, 16 * 24);
    assert.equal(camp.warehouse.usedSlots, 32);
    const stone = camp.warehouse.items.find((i) => i.itemId === "Stone");
    const ore = camp.warehouse.items.find((i) => i.itemId === "Ore");
    const wood = camp.warehouse.items.find((i) => i.itemId === "Wood");
    assert.deepEqual(stone, { itemId: "Stone", totalCount: 8000, chestCount: 8 });
    assert.deepEqual(ore, { itemId: "Ore", totalCount: 4000, chestCount: 8 });
    assert.deepEqual(wood, { itemId: "Wood", totalCount: 2800, chestCount: 16 });
    assert.equal(camp.warehouse.guildChest?.totalItems, 300);

    // Logistics
    assert.equal(camp.logistics.totalFoodCount, 165);
    assert.equal(camp.logistics.hasMedicineBox, true);
    assert.equal(camp.logistics.medicineTotalCount, 0);
    assert.equal(camp.logistics.beds.total, 1);
    assert.equal(camp.logistics.beds.workers, 2);
    assert.equal(camp.logistics.beds.deficit, 1);
    assert.equal(camp.logistics.hotSprings.total, 2);
    assert.equal(camp.logistics.hotSprings.highGrade, 1);
    assert.equal(camp.logistics.monitoringStandPresent, true);

    // Production: 9999 full detection, stove recipe, power, incubator, breeding, expedition, lab 100%
    const stonePit = camp.production.gatheringSites.find((s) => s.mapObjectId === "StonePit")!;
    assert.equal(stonePit.isFull9999, true);
    assert.equal(stonePit.totalCount, 9999);
    const oreMine = camp.production.gatheringSites.find((s) => s.mapObjectId === "OreMining")!;
    assert.equal(oreMine.isFull9999, false);

    const kitchen = camp.production.craftingStations.find((s) => s.mapObjectId === "ElectricKitchen")!;
    assert.equal(kitchen.activeRecipeId, "Salad");
    assert.equal(kitchen.completedCount, 75);
    assert.equal(kitchen.progressPct, 75);

    assert.equal(camp.production.power.chargePct, 85);
    assert.equal(camp.production.incubators[0].ready, true);
    assert.equal(camp.production.breedingFarms[0].cakeCount, 18);
    assert.equal(camp.production.breedingFarms[0].eggCount, 2);
    assert.equal(camp.production.expeditions[0].status, "running");
    assert.equal(camp.production.expeditions[0].progressPct, 50);
    assert.equal(camp.production.labResearch?.readyToClaim, true);
    assert.equal(camp.production.labResearch?.currentResearchId, "Mining1_3");

    // Workers: suitabilities, disabled toggle, fixed assignment, sickness, starvation
    assert.equal(camp.workers.length, 2);
    const anubis = camp.workers.find((w) => w.characterId === "Anubis")!;
    assert.equal(anubis.nickname, "矿工老大");
    assert.equal(anubis.friendshipRank, 4);
    assert.equal(anubis.stomachPct, 80);
    assert.equal(anubis.fixedAssignment?.facilityMapObjectId, "StonePit");
    const transportSuit = anubis.suitabilities.find((s) => s.type === "Transport")!;
    assert.equal(transportSuit.level, 2);
    assert.equal(transportSuit.enabled, false);
    const miningSuit = anubis.suitabilities.find((s) => s.type === "Mining")!;
    assert.equal(miningSuit.level, 3);
    assert.equal(miningSuit.enabled, true);

    const jorm = camp.workers.find((w) => w.characterId === "BOSS_Umihebi_Fire")!;
    assert.equal(jorm.isBoss, true);
    assert.equal(jorm.sickness, "Depression");
    assert.equal(jorm.hungerType, "Starvation");

    // Alerts cover sick, starving, low SAN, empty medicine box, 9999 full, lab ready, bed deficit
    const codes = new Set(camp.alerts.map((a) => a.code));
    assert.ok(codes.has("sick_pals"));
    assert.ok(codes.has("starving_pals"));
    assert.ok(codes.has("low_san"));
    assert.ok(codes.has("medicine_box_empty"));
    assert.ok(codes.has("storage_full_9999"));
    assert.ok(codes.has("lab_ready"));
    assert.ok(codes.has("bed_deficit"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("buildMonitorSnapshot: merges Live Bridge + PalDefender + Level.sav and degrades cleanly when bridge inactive", async () => {
  const saveData = await parseMonitorLevelJsonStream(Readable.from([buildRealisticLevelJson()]));
  const pdGuilds: PdGuildList = {
    available: true,
    detailed: true,
    guilds: [
      {
        id: GUILD_ID,
        name: "帕鲁打工协会",
        level: 20,
        adminName: "Host",
        memberCount: 2,
        members: [],
        bases: [{ id: BASE_ID, worldX: 10000, worldY: 20000 }],
      },
    ],
  };
  const pdDetails = new Map<string, PdGuildDetail>();

  // Case 1: Bridge inactive -> readOnly fallback
  const inactiveBridge: MonitorBridgeStatus = {
    supported: true,
    ue4ssInstalled: false,
    ue4ssVersion: null,
    installed: false,
    enabled: false,
    running: false,
    version: null,
    stale: true,
    lastHeartbeatAt: null,
    lastError: null,
  };
  const roSnap = buildMonitorSnapshot({
    worldGuid: "WORLD123",
    saveData,
    saveMeta: { available: true, levelSavMtime: "2026-12-17T00:00:00.000Z", parsedAt: "2026-12-17T00:00:01.000Z", cached: true, error: null },
    pdGuilds,
    pdGuildDetails: pdDetails,
    liveState: null,
    bridgeStatus: inactiveBridge,
    maxWorkersSetting: 15,
  });
  assert.equal(roSnap.readOnly, true);
  assert.equal(roSnap.camps[0].maxWorkers, 15);
  assert.ok(roSnap.camps[0].alerts.some((a) => a.code === "bridge_inactive"));

  // Case 2: Bridge active -> live values overlay cleanly
  const activeBridge: MonitorBridgeStatus = {
    supported: true,
    ue4ssInstalled: true,
    ue4ssVersion: "v3.0.1",
    installed: true,
    enabled: true,
    running: true,
    version: "1.0.0",
    stale: false,
    lastHeartbeatAt: "2026-12-17T00:05:00.000Z",
    lastError: null,
  };
  const liveState: LiveMonitorState = {
    updatedAt: "2026-12-17T00:05:00.000Z",
    camps: [
      {
        id: BASE_ID,
        workHardType: "SuperHard",
        workers: [
          {
            instanceId: "ffff0000-0000-0000-0000-000000000001",
            san: 95,
            stomach: 290,
            maxStomach: 300,
            actionRaw: "BP_AIAction_BaseCampWorker_Mining_C",
            worldPos: { x: 10300, y: 20450, z: 500 },
            suitabilities: {
              Transport: { level: 2, enabled: true }, // re-enabled live
            },
          },
          {
            instanceId: "ffff0000-0000-0000-0000-000000000003", // brand new worker not in save yet
            characterId: "WoolFox",
            level: 12,
            san: 100,
            actionRaw: "Action_Spa",
            worldPos: { x: 12500, y: 20000, z: 500 }, // out of bounds -> stuckSuspected
          },
        ],
      },
    ],
  };
  const liveSnap = buildMonitorSnapshot({
    worldGuid: "WORLD123",
    saveData,
    saveMeta: { available: true, levelSavMtime: "2026-12-17T00:00:00.000Z", parsedAt: "2026-12-17T00:00:01.000Z", cached: true, error: null },
    pdGuilds,
    pdGuildDetails: pdDetails,
    liveState,
    bridgeStatus: activeBridge,
  });
  assert.equal(liveSnap.readOnly, false);
  const camp = liveSnap.camps[0];
  assert.equal(camp.workHardType, "SuperHard");
  assert.equal(camp.workHardSource, "live");
  const anubis = camp.workers.find((w) => w.characterId === "Anubis")!;
  assert.equal(anubis.source, "merged");
  assert.equal(anubis.san, 95);
  assert.equal(anubis.action.category, "mining");
  assert.equal(anubis.suitabilities.find((s) => s.type === "Transport")?.enabled, true);
  assert.equal(anubis.position?.outOfBounds, false);

  const fox = camp.workers.find((w) => w.characterId === "WoolFox")!;
  assert.equal(fox.source, "live");
  assert.equal(fox.action.category, "spa");
  assert.equal(fox.position?.outOfBounds, true);
  assert.ok(camp.alerts.some((a) => a.code === "stuck_pals"));
  assert.ok(!camp.alerts.some((a) => a.code === "bridge_inactive"));

  // Case 3: Live bridge running (non-Init) with workers: [] (e.g. last worker recalled to_palbox)
  // must clear stale Level.sav workers; while workerDirectorState="Init" keeps Level.sav fallback.
  // Also verify multiple live PalWorkBase entries sharing one facilityId OR assignable & union assignedWorkerIds.
  const emptyLiveSnap = buildMonitorSnapshot({
    worldGuid: "WORLD123",
    saveData,
    saveMeta: { available: true, levelSavMtime: "2026-12-17T00:00:00.000Z", parsedAt: "2026-12-17T00:00:01.000Z", cached: true, error: null },
    pdGuilds,
    pdGuildDetails: pdDetails,
    liveState: {
      updatedAt: "2026-12-17T00:06:00.000Z",
      camps: [
        {
          id: BASE_ID,
          workerDirectorState: "Active",
          workers: [],
          facilities: [
            {
              facilityId: "dddd0000-0000-0000-0000-000000000001",
              workId: "aaaa0000-0000-0000-0000-000000000101",
              mapObjectId: "StonePit",
              assignable: true,
              assignedWorkerIds: ["ffff0000-0000-0000-0000-000000000001"],
            },
            {
              facilityId: "dddd0000-0000-0000-0000-000000000001",
              workId: "aaaa0000-0000-0000-0000-000000000102",
              mapObjectId: "StonePit",
              assignable: false,
              assignedWorkerIds: ["ffff0000-0000-0000-0000-000000000002"],
            },
          ],
        },
      ],
    },
    bridgeStatus: activeBridge,
  });
  assert.equal(emptyLiveSnap.camps[0].workers.length, 0);
  assert.equal(emptyLiveSnap.camps[0].workerCount, 0);
  const sharedStonePit = emptyLiveSnap.camps[0].facilities.find((f) => f.id === "dddd0000-0000-0000-0000-000000000001")!;
  assert.equal(sharedStonePit.assignable, true);
  assert.deepEqual(sharedStonePit.assignedWorkerIds, [
    "ffff0000-0000-0000-0000-000000000001",
    "ffff0000-0000-0000-0000-000000000002",
  ]);
  assert.ok(sharedStonePit.workIds.includes("aaaa0000-0000-0000-0000-000000000101"));
  assert.ok(sharedStonePit.workIds.includes("aaaa0000-0000-0000-0000-000000000102"));

  const initLiveSnap = buildMonitorSnapshot({
    worldGuid: "WORLD123",
    saveData,
    saveMeta: { available: true, levelSavMtime: "2026-12-17T00:00:00.000Z", parsedAt: "2026-12-17T00:00:01.000Z", cached: true, error: null },
    pdGuilds,
    pdGuildDetails: pdDetails,
    liveState: {
      updatedAt: "2026-12-17T00:06:00.000Z",
      camps: [{ id: BASE_ID, workerDirectorState: "Init", workers: [] }],
    },
    bridgeStatus: activeBridge,
  });
  assert.equal(initLiveSnap.camps[0].workers.length, 2, "Init state preserves save fallback workers");
});

test("createLevelMonitorLoader: caches by mtime+size and always removes temp dirs on success and failure", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "monitor-cache-test-"));
  const workDir = path.join(tmp, "work");
  fs.mkdirSync(workDir, { recursive: true });
  const levelSav = path.join(tmp, "Level.sav");
  fs.writeFileSync(levelSav, "fake-sav-v1");

  let convertCalls = 0;
  const loader = createLevelMonitorLoader();
  const mockConvert = async (_savCopy: string, jsonOut: string) => {
    convertCalls += 1;
    fs.writeFileSync(jsonOut, buildRealisticLevelJson(), "utf8");
  };

  try {
    // First call parses and caches
    const r1 = await loader.loadFromFile(levelSav, "W1", workDir, mockConvert);
    assert.equal(r1.available, true);
    assert.equal(r1.cached, false);
    assert.equal(convertCalls, 1);
    assert.equal(fs.readdirSync(workDir).length, 0, "temp dir must be cleaned after success");

    // Second call with unchanged mtime+size hits cache
    const r2 = await loader.loadFromFile(levelSav, "W1", workDir, mockConvert);
    assert.equal(r2.available, true);
    assert.equal(r2.cached, true);
    assert.equal(convertCalls, 1);

    // Mutate Level.sav size -> invalidates cache
    fs.writeFileSync(levelSav, "fake-sav-v2-longer");
    const r3 = await loader.loadFromFile(levelSav, "W1", workDir, mockConvert);
    assert.equal(r3.available, true);
    assert.equal(r3.cached, false);
    assert.equal(convertCalls, 2);

    // Failed conversion still cleans temp dir and falls back to previous cached snapshot
    fs.writeFileSync(levelSav, "fake-sav-v3-even-longer");
    const r4 = await loader.loadFromFile(levelSav, "W1", workDir, async () => {
      throw new Error("simulated palsav crash");
    });
    assert.equal(r4.available, true);
    assert.equal(r4.cached, true);
    assert.match(r4.error ?? "", /simulated palsav crash/);
    assert.equal(fs.readdirSync(workDir).length, 0, "temp dir must be cleaned even after error");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("monitor-save: suitability books (GotWorkSuitabilityAddRankList), Lv1-10 cap, craftSpeed & HP/stomach preservation", async () => {
  const palId = "aaaa1111-0000-0000-0000-000000000001";
  const doc = {
    properties: {
      worldSaveData: {
        value: {
          BaseCampSaveData: {
            value: [
              {
                key: BASE_ID,
                value: {
                  RawData: {
                    value: {
                      id: BASE_ID,
                      name: "主据点",
                      state: 0,
                      area_range: 3500,
                      group_id_belong_to: GUILD_ID,
                      transform: { translation: { x: 0, y: 0, z: 0 } },
                    },
                  },
                  WorkerDirector: {
                    value: { RawData: { value: { container_id: WORKER_CONT_ID } } },
                  },
                },
              },
            ],
          },
          CharacterSaveParameterMap: {
            value: [
              makeWorkerPal({
                instanceId: palId,
                characterId: "BOSS_Anubis",
                level: 55,
                slotIndex: 0,
                rank: 5, // 4-star condensed
                craftSpeedBase: 70,
                rankCraftSpeed: 10, // +30% souls
                passives: ["CraftSpeed_up3", "CraftSpeed_up2"], // +75% + 50% = +125%; total mult 2.55 -> 179
                hpRaw: 2400000,
                maxHpRaw: 3200000,
                stomach: 510,
                maxStomach: 540,
                // Palworld v1.1 Anubis base levels: 6/6/4 + books (+2 Handcraft, +5 Mining capped at 10)
                craftSpeeds: [
                  ["Handcraft", 6],
                  ["Mining", 6],
                  ["Transport", 4],
                ],
                suitabilityAddRanks: [
                  ["Handcraft", 2],
                  ["Mining", 5],
                ],
              }),
            ],
          },
        },
      },
    },
  };

  const parsed = await parseMonitorLevelJsonStream(Readable.from([JSON.stringify(doc)]));
  const w = parsed.camps[0].workers[0];
  // GotWorkSuitabilityAddRankList nested Rank must NOT clobber Pal condensation Rank=5
  assert.equal(w.rank, 5);
  assert.equal(w.suitabilities.find((s) => s.type === "Handcraft")?.level, 8);
  assert.equal(w.suitabilities.find((s) => s.type === "Mining")?.level, 10); // capped at Palworld 1.0+ max 10
  assert.equal(w.suitabilities.find((s) => s.type === "Transport")?.level, 4);
  assert.equal(w.craftSpeed, 179); // 70 * (1 + 0.30 + 0.75 + 0.50) = 178.5 -> 179
  assert.equal(w.craftSpeedSoulRank, 10);
  assert.equal(w.hp, 2400);
  assert.equal(w.maxHp, 3200);
  assert.equal(w.stomach, 510);
  assert.equal(w.maxStomach, 540);
  assert.equal(w.stomachPct, 94);

  // Merge with live bridge: verify live suitabilities overwrite (never double-add) and live HP/craftSpeed fallback to save when omitted
  const activeBridge: MonitorBridgeStatus = {
    supported: true,
    ue4ssInstalled: true,
    ue4ssVersion: "palworld-4.0.0",
    installed: true,
    enabled: true,
    running: true,
    version: "1.0.1",
    stale: false,
    lastHeartbeatAt: "2026-12-17T00:05:00.000Z",
    lastError: null,
  };
  const merged = buildMonitorSnapshot({
    worldGuid: "W1",
    saveData: parsed,
    saveMeta: { available: true, levelSavMtime: null, parsedAt: null, cached: false, error: null },
    pdGuilds: null,
    pdGuildDetails: new Map(),
    liveState: {
      updatedAt: "2026-12-17T00:05:00.000Z",
      camps: [
        {
          id: BASE_ID,
          workerDirectorState: "WaitForLoadingAround",
          workers: [
            {
              instanceId: palId,
              characterId: "BOSS_Anubis",
              actorSpawned: false,
              actionCategory: "idle", // even if older bridge reports idle while hibernated
              targetFacilityId: "dddd0000-0000-0000-0000-000000000001",
              targetFacilityType: "CopperPit",
              fixedFacilityId: "dddd0000-0000-0000-0000-000000000001",
              fixedFacilityMapObjectId: "CopperPit",
              suitabilities: {
                Handcraft: { level: 6, enabled: false },
                Mining: { level: 6, enabled: true },
                Transport: { level: 4, enabled: true },
              },
            },
          ],
        },
      ],
    },
    bridgeStatus: activeBridge,
  });

  const mw = merged.camps[0].workers[0];
  // Live suitabilities overwrite save cleanly without double-counting
  assert.equal(mw.suitabilities.find((s) => s.type === "Handcraft")?.level, 6);
  assert.equal(mw.suitabilities.find((s) => s.type === "Handcraft")?.enabled, false);
  assert.equal(mw.suitabilities.find((s) => s.type === "Mining")?.level, 6);
  assert.equal(mw.suitabilities.find((s) => s.type === "Transport")?.level, 4);
  // Hibernated camp MUST classify unspawned worker as "hibernated" (not "idle") while keeping target facility
  assert.equal(mw.action.category, "hibernated");
  assert.equal(mw.action.targetFacilityType, "CopperPit");
  assert.equal(mw.fixedAssignment?.facilityMapObjectId, "CopperPit");
  // Save hp/maxHp/craftSpeed/stomach/maxStomach preserved when live omits them
  assert.equal(mw.hp, 2400);
  assert.equal(mw.maxHp, 3200);
  assert.equal(mw.craftSpeed, 179);
  assert.equal(mw.stomach, 510);
  assert.equal(mw.maxStomach, 540);

  // Active camp with spawned actor truly idling MUST remain "idle" (not "hibernated")
  const activeSnap = buildMonitorSnapshot({
    worldGuid: "W1",
    saveData: parsed,
    saveMeta: { available: true, levelSavMtime: null, parsedAt: null, cached: false, error: null },
    pdGuilds: null,
    pdGuildDetails: new Map(),
    liveState: {
      updatedAt: "2026-12-17T00:06:00.000Z",
      camps: [
        {
          id: BASE_ID,
          workerDirectorState: "Active",
          workers: [
            {
              instanceId: palId,
              characterId: "BOSS_Anubis",
              actorSpawned: true,
              actionCategory: "idle",
              hp: 2100,
              maxHp: 3200,
              craftSpeed: 215,
              targetFacilityId: null,
              targetFacilityType: null,
              fixedFacilityId: null,
            },
          ],
        },
      ],
    },
    bridgeStatus: activeBridge,
  });
  const aw = activeSnap.camps[0].workers[0];
  assert.equal(aw.action.category, "idle");
  assert.equal(aw.action.targetFacilityId, null);
  assert.equal(aw.action.targetFacilityType, null);
  assert.equal(aw.fixedAssignment, null);
  assert.equal(aw.hp, 2100);
  assert.equal(aw.craftSpeed, 215);
});

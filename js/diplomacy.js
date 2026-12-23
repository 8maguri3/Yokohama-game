window.YOKOHAMA_DIPLOMACY = (function () {
  "use strict";

  var TREATY_MONTHS = 12;
  var ACTIONS = [
    { id: "friendship", label: "友好関係を構築", cost: 500, effect: "友好度 +20" },
    { id: "alliance", label: "同盟を締結", cost: 1500, effect: "12か月有効" },
    { id: "nonAggression", label: "不可侵条約を締結", cost: 1000, effect: "12か月有効" },
    { id: "breakAlliance", label: "同盟を破棄", cost: 500, effect: "同盟を解除" },
    { id: "breakNonAggression", label: "不可侵条約を破棄", cost: 500, effect: "不可侵条約を解除" },
    { id: "declareWar", label: "宣戦布告", cost: 1000, effect: "戦争状態になる" }
  ];

  function getRelationKey(firstId, secondId) {
    return [firstId, secondId].sort().join("|");
  }

  function getRelation(state, firstId, secondId) {
    if (firstId === secondId) {
      return null;
    }
    return state.diplomacy[getRelationKey(firstId, secondId)] || null;
  }

  function getActions(state, targetId, factionId) {
    var actorId = factionId || state.playerDistrictId;
    var actor = state.factions.find(function (faction) {
      return faction.id === actorId;
    });
    var target = state.factions.find(function (faction) {
      return faction.id === targetId;
    });
    if (!actor || !target || actor.id === target.id) {
      return [];
    }
    var relation = getRelation(state, actor.id, target.id);
    if (!relation) {
      return [];
    }
    var isPlayer = (state.humanFactionIds || [state.playerDistrictId]).indexOf(actorId) !== -1;
    var actionUsed = isPlayer
      ? state.playerActionUsedByFaction
        ? Boolean(state.playerActionUsedByFaction[actorId])
        : actorId === state.playerDistrictId && state.playerActionUsed
      : Boolean(state.cpuActionUsed && state.cpuActionUsed[actorId]);

    return ACTIONS.map(function (action) {
      var reason = "";
      switch (action.id) {
        case "friendship":
          if (relation.atWar) {
            reason = "戦争中";
          } else if (relation.friendship >= 100) {
            reason = "友好度が上限";
          }
          break;
        case "alliance":
          if (relation.atWar) {
            reason = "戦争中";
          } else if (relation.allianceMonths > 0) {
            reason = "同盟締結済み";
          }
          break;
        case "nonAggression":
          if (relation.atWar) {
            reason = "戦争中";
          } else if (relation.nonAggressionMonths > 0) {
            reason = "不可侵条約締結済み";
          }
          break;
        case "breakAlliance":
          if (relation.allianceMonths === 0) {
            reason = "有効な同盟がありません";
          }
          break;
        case "breakNonAggression":
          if (relation.nonAggressionMonths === 0) {
            reason = "有効な不可侵条約がありません";
          }
          break;
        case "declareWar":
          if (relation.atWar) {
            reason = "すでに戦争中";
          } else if (relation.allianceMonths > 0 || relation.nonAggressionMonths > 0) {
            reason = "先に有効な条約を破棄してください";
          }
          break;
      }

      if (!reason && actionUsed) {
        reason = "今月の行動は完了";
      } else if (!reason && actor.funds < action.cost) {
        reason = "資金不足";
      }

      return {
        id: action.id,
        label: action.label,
        cost: action.cost,
        effect: action.effect,
        available: reason === "",
        reason: reason
      };
    });
  }

  function applyAction(state, targetId, actionId, factionId) {
    if (!state || !Array.isArray(state.factions) || !state.diplomacy) {
      throw new Error("A valid game state is required to perform a diplomatic action.");
    }

    var actorId = factionId || state.playerDistrictId;
    var target = state.factions.find(function (faction) {
      return faction.id === targetId;
    });
    var relation = target ? getRelation(state, actorId, target.id) : null;
    var action = getActions(state, targetId, actorId).find(function (option) {
      return option.id === actionId;
    });
    if (!action) {
      throw new Error("The requested diplomatic action does not exist.");
    }
    if (!action.available) {
      throw new Error(action.reason + "のため、この外交行動は実行できません。");
    }

    window.YOKOHAMA_GAME.recordFactionAction(state, actorId, action.cost, action.label);
    if ((state.humanFactionIds || [state.playerDistrictId]).indexOf(actorId) !== -1) {
      state.actionPointsByFaction = state.actionPointsByFaction || {};
      state.actionPointsByFaction[actorId] = Math.max(
        0,
        (state.actionPointsByFaction[actorId] || 0) - 1
      );
      if (actorId === state.playerDistrictId) {
        state.actionPoints = Math.max(0, (state.actionPoints || 0) - 1);
        state.playerActionUsed = state.actionPoints === 0;
      }
    }
    switch (action.id) {
      case "friendship":
        relation.friendship = Math.min(100, relation.friendship + 20);
        break;
      case "alliance":
        relation.allianceMonths = TREATY_MONTHS;
        break;
      case "nonAggression":
        relation.nonAggressionMonths = TREATY_MONTHS;
        break;
      case "breakAlliance":
        relation.allianceMonths = 0;
        break;
      case "breakNonAggression":
        relation.nonAggressionMonths = 0;
        break;
      case "declareWar":
        relation.atWar = true;
        relation.friendship = 0;
        break;
    }

    return {
      name: action.label,
      effect: action.effect,
      cost: action.cost,
      friendship: relation.friendship,
      allianceMonths: relation.allianceMonths,
      nonAggressionMonths: relation.nonAggressionMonths,
      atWar: relation.atWar
    };
  }

  function advanceMonth(state) {
    var expired = [];
    Object.keys(state.diplomacy).forEach(function (key) {
      var relation = state.diplomacy[key];
      var ids = key.split("|");

      if (relation.allianceMonths > 0) {
        relation.allianceMonths -= 1;
        if (relation.allianceMonths === 0) {
          expired.push({ type: "alliance", firstId: ids[0], secondId: ids[1] });
        }
      }
      if (relation.nonAggressionMonths > 0) {
        relation.nonAggressionMonths -= 1;
        if (relation.nonAggressionMonths === 0) {
          expired.push({ type: "nonAggression", firstId: ids[0], secondId: ids[1] });
        }
      }
    });
    return expired;
  }

  return {
    treatyMonths: TREATY_MONTHS,
    getRelation: getRelation,
    getActions: getActions,
    applyAction: applyAction,
    advanceMonth: advanceMonth
  };
}());

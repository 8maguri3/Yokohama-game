window.YOKOHAMA_DIPLOMACY = (function () {
  "use strict";

  var TREATY_MONTHS = 12;
  var ACTIONS = [
    { id: "friendship", label: "友好関係を構築", cost: 500, effect: "友好度 +20", points: 1 },
    { id: "alliance", label: "同盟を締結", cost: 1400, effect: "12か月有効・相手の承認が必要", points: 1 },
    { id: "nonAggression", label: "不可侵条約を締結", cost: 900, effect: "12か月有効", points: 1 },
    { id: "breakAlliance", label: "同盟を破棄", cost: 500, effect: "同盟を解除", points: 1 },
    { id: "breakNonAggression", label: "不可侵条約を破棄", cost: 500, effect: "不可侵条約を解除", points: 1 },
    { id: "declareWar", label: "宣戦布告", cost: 900, effect: "戦争状態になる", points: 1 }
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
      ? state.actionPointsByFaction
        ? (state.actionPointsByFaction[actorId] || 0) <= 0
        : actorId === state.playerDistrictId && (state.actionPoints || 0) <= 0
      : Boolean(state.cpuActionUsed && state.cpuActionUsed[actorId]);

    return ACTIONS.map(function (action) {
      var reason = "";
      var actionCost = (window.YOKOHAMA_BALANCE &&
        window.YOKOHAMA_BALANCE.diplomacyCosts &&
        window.YOKOHAMA_BALANCE.diplomacyCosts[action.id]) || action.cost;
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
      } else if (!reason && isPlayer &&
                 state.actionPointsByFaction &&
                 (state.actionPointsByFaction[actorId] || 0) < (action.points || 1)) {
        reason = "行動ポイント不足";
      } else if (!reason && actor.funds < actionCost) {
        reason = "資金不足";
      }

      return {
        id: action.id,
        label: action.label,
        cost: (window.YOKOHAMA_BALANCE &&
          window.YOKOHAMA_BALANCE.diplomacyCosts &&
          window.YOKOHAMA_BALANCE.diplomacyCosts[action.id]) || action.cost,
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

  function getAllianceRequestDetails(state, applicantId, targetId) {
    var applicant = state.factions.find(function (faction) { return faction.id === applicantId; });
    var target = state.factions.find(function (faction) { return faction.id === targetId; });
    if (!applicant || !target) return null;
    var territoryCount = function (factionId) {
      return Object.keys(state.territoryOwners).filter(function (territoryId) {
        return state.territoryOwners[territoryId] === factionId;
      }).length;
    };
    return {
      applicantId: applicantId,
      applicantName: applicant.name,
      targetId: targetId,
      targetName: target.name,
      friendship: getRelation(state, applicantId, targetId).friendship,
      targetTerritories: territoryCount(targetId),
      applicantTerritories: territoryCount(applicantId),
      targetMilitary: target.military,
      targetEconomy: target.economy,
      applicantMilitary: applicant.military,
      applicantEconomy: applicant.economy
    };
  }

  function shouldCpuAcceptAlliance(state, applicant, target) {
    var relation = getRelation(state, applicant.id, target.id);
    var score = relation.friendship - 30;
    score += target.military >= applicant.military ? 10 : -5;
    score += target.personality === "diplomatic" ? 20 : 0;
    score += target.personality === "defensive" ? 8 : 0;
    score += target.personality === "expansion" ? -12 : 0;
    if (relation.atWar) return false;
    if (getAllianceRequestDetails(state, applicant.id, target.id).applicantTerritories > 8) {
      score -= 15;
    }
    return score >= 35;
  }

  function requestAlliance(state, applicantId, targetId) {
    var applicant = state.factions.find(function (faction) { return faction.id === applicantId; });
    var target = state.factions.find(function (faction) { return faction.id === targetId; });
    if (!applicant || !target) throw new Error("同盟申請の相手を確認できません。");
    var relation = getRelation(state, applicantId, targetId);
    if (!relation || relation.atWar) throw new Error("戦争中は同盟を締結できません。");

    var humanIds = state.humanFactionIds || [state.playerDistrictId];
    if (humanIds.indexOf(targetId) !== -1) {
      state.pendingAllianceRequest = getAllianceRequestDetails(state, applicantId, targetId);
      return { status: "pending", request: state.pendingAllianceRequest };
    }
    if (shouldCpuAcceptAlliance(state, applicant, target)) {
      var result = applyAction(state, targetId, "alliance", applicantId);
      relation.friendship = Math.min(100, relation.friendship + 5);
      return { status: "accepted", result: result };
    }
    relation.friendship = Math.max(0, relation.friendship - 8);
    return { status: "rejected", friendship: relation.friendship };
  }

  function resolveAllianceRequest(state, accepted) {
    var request = state.pendingAllianceRequest;
    if (!request) throw new Error("処理待ちの同盟申請はありません。");
    var relation = getRelation(state, request.applicantId, request.targetId);
    if (accepted) {
      relation.allianceMonths = TREATY_MONTHS;
      relation.friendship = Math.min(100, relation.friendship + 5);
    } else {
      relation.friendship = Math.max(0, relation.friendship - 8);
    }
    var result = accepted ? "accepted" : "rejected";
    delete state.pendingAllianceRequest;
    return { status: result, friendship: relation.friendship };
  }

  return {
    treatyMonths: TREATY_MONTHS,
    getRelation: getRelation,
    getActions: getActions,
    applyAction: applyAction,
    requestAlliance: requestAlliance,
    resolveAllianceRequest: resolveAllianceRequest,
    getAllianceRequestDetails: getAllianceRequestDetails,
    advanceMonth: advanceMonth
  };
}());

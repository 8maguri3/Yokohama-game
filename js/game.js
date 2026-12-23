window.YOKOHAMA_GAME = (function () {
  "use strict";

  var START_YEAR = 2026;
  var START_MONTH = 1;
  var INVASION_COST = 2000;
  var DOMESTIC_ACTIONS = [
    { id: "economy", name: "経済振興", cost: 1800, stat: "economy", statName: "経済力", increase: 5 },
    { id: "military", name: "軍備増強", cost: 1500, stat: "military", statName: "軍事力", increase: 5 },
    { id: "welfare", name: "民生改善", cost: 1200, stat: "support", statName: "支持率", increase: 5 },
    { id: "commerce", name: "商業振興", cost: 1600, stat: "economy", statName: "経済力", increase: 6, points: 1 },
    { id: "industry", name: "工業開発", cost: 2000, stat: "economy", statName: "経済力", increase: 5, militaryIncrease: 3, points: 2 },
    { id: "education", name: "教育投資", cost: 1500, stat: "development", statName: "発展度", increase: 6, points: 1 },
    { id: "infrastructure", name: "インフラ整備", cost: 2200, stat: "transport", statName: "交通力", increase: 6, points: 2 },
    { id: "taxCut", name: "減税", cost: 800, stat: "support", statName: "支持率", increase: 4, taxLoss: true, points: 1 }
  ];

  function isPlayerFaction(state, factionId) {
    return (state.humanFactionIds || [state.playerDistrictId]).indexOf(factionId) !== -1;
  }

  function hasPlayerUsedAction(state, factionId) {
    if (state.playerActionUsedByFaction) {
      return Boolean(state.playerActionUsedByFaction[factionId]);
    }
    return factionId === state.playerDistrictId && state.playerActionUsed;
  }

  function getActionPoints(state, factionId) {
    if (state.actionPointsByFaction) {
      return state.actionPointsByFaction[factionId] || 0;
    }
    return factionId === state.playerDistrictId ? (state.actionPoints || 0) : 0;
  }

  function spendActionPoints(state, factionId, points) {
    if (state.actionPointsByFaction) {
      state.actionPointsByFaction[factionId] = Math.max(
        0,
        getActionPoints(state, factionId) - points
      );
    }
    if (factionId === state.playerDistrictId) {
      state.actionPoints = Math.max(0, (state.actionPoints || 0) - points);
      state.playerActionUsed = state.actionPoints === 0;
    }
  }

  function monthlyIncome(district) {
    var income = Math.floor(district.population * district.economy / 2);
    var traitEffect = district.trait && district.trait.effect;
    if (traitEffect) {
      if (traitEffect.commerce) income += Math.floor(district.economy * traitEffect.commerce / 100);
      if (traitEffect.industry) income += Math.floor(district.economy * traitEffect.industry / 200);
      if (traitEffect.transport) income += Math.floor(district.transport * traitEffect.transport / 100);
    }
    return income;
  }

  function createState(districts, playerDistrictId, options) {
    options = options || {};
    var scenario = options.scenario || "independent";
    var difficulty = options.difficulty || "normal";
    var cpuStrength = options.cpuStrength || "normal";
    if (!districts.some(function (district) {
      return district.id === playerDistrictId;
    })) {
      throw new Error("Player district must be one of the game factions.");
    }

    var factions = districts.map(function (district) {
      var faction = {
        id: district.id,
        name: district.name,
        shortName: district.shortName,
        population: district.population,
        funds: district.funds,
        economy: district.economy,
        military: district.military,
        support: district.support,
        development: district.development || 65,
        stability: district.stability || 75,
        transport: district.transport || 65,
        trait: district.trait,
        personality: district.personality || "balance",
        color: district.color
      };
      if (scenario === "recession") {
        faction.economy = Math.max(35, faction.economy - 12);
        faction.development = Math.max(30, faction.development - 8);
      }
      if (scenario === "economic") {
        if (["nishi", "naka", "kohoku", "tsuzuki"].indexOf(faction.id) !== -1) {
          faction.economy = Math.min(100, faction.economy + 15);
          faction.development = Math.min(100, faction.development + 10);
        }
      }
      if (scenario === "weak") {
        if (faction.id === playerDistrictId) {
          faction.funds = 4500;
          faction.military = Math.max(35, faction.military - 15);
          faction.economy = Math.max(35, faction.economy - 10);
        }
      }
      if (difficulty === "easy") {
        if (faction.id === playerDistrictId) faction.funds += 3000;
        if (faction.id !== playerDistrictId) faction.military = Math.max(35, faction.military - 5);
      } else if (difficulty === "hard") {
        if (faction.id !== playerDistrictId) faction.military = Math.min(100, faction.military + 8);
      }
      if (cpuStrength === "strong") {
        if (faction.id !== playerDistrictId) {
          faction.funds += 2500;
          faction.military = Math.min(100, faction.military + 8);
        }
      } else if (cpuStrength === "weak") {
        if (faction.id !== playerDistrictId) {
          faction.funds = Math.max(4000, faction.funds - 1500);
          faction.military = Math.max(35, faction.military - 8);
        }
      }
      return faction;
    });
    if (scenario === "two") {
      var westIds = ["asahi","hodogaya","seya","izumi","totsuka","nishi","naka","sakae","konan","minami","isogo","kanazawa"];
      var westLeaderId = westIds.indexOf(playerDistrictId) !== -1 ? playerDistrictId : "nishi";
      var eastLeaderId = westIds.indexOf(playerDistrictId) === -1 ? playerDistrictId : "kohoku";
      factions = factions.filter(function (faction) {
        return faction.id === westLeaderId || faction.id === eastLeaderId;
      }).map(function (leader) {
        leader.population = 0;
        leader.funds = 0;
        leader.economy = 0;
        leader.military = 0;
        leader.support = 0;
        return leader;
      });
      districts.forEach(function (district) {
        var member = factions.find(function (faction) {
          return westIds.indexOf(district.id) !== -1
            ? faction.id === westLeaderId
            : faction.id === eastLeaderId;
        });
        if (!member) return;
        member.population += district.population;
        member.funds += district.funds;
        member.economy = Math.max(member.economy, district.economy);
        member.military = Math.max(member.military, district.military);
        member.support = Math.max(member.support, district.support);
      });
    } else if (scenario === "random") {
      factions.forEach(function (faction, index) {
        var shift = ((index * 7 + 3) % 17) - 8;
        faction.population = Math.max(8, Math.round((faction.population + shift * 0.15) * 10) / 10);
        faction.funds = Math.max(4000, faction.funds + shift * 300);
        faction.economy = Math.max(35, Math.min(100, faction.economy + shift));
        faction.military = Math.max(35, Math.min(100, faction.military + shift));
      });
    }
    var financeHistory = {};
    var territoryOwners = {};
    factions.forEach(function (faction) {
      financeHistory[faction.id] = [];
      if (scenario !== "two") {
        territoryOwners[faction.id] = faction.id;
      }
    });
    if (scenario === "two") {
      var westIds = ["asahi","hodogaya","seya","izumi","totsuka","nishi","naka","sakae","konan","minami","isogo","kanazawa"];
      var westLeaderId = westIds.indexOf(playerDistrictId) !== -1 ? playerDistrictId : "nishi";
      var eastLeaderId = westIds.indexOf(playerDistrictId) === -1 ? playerDistrictId : "kohoku";
      districts.forEach(function (district) {
        territoryOwners[district.id] = westIds.indexOf(district.id) !== -1
          ? westLeaderId
          : eastLeaderId;
      });
    }
    var diplomacy = {};
    for (var first = 0; first < factions.length; first += 1) {
      for (var second = first + 1; second < factions.length; second += 1) {
        var ids = [factions[first].id, factions[second].id].sort();
        diplomacy[ids.join("|")] = {
          friendship: 50,
          allianceMonths: 0,
          nonAggressionMonths: 0,
          atWar: false
        };
      }
    }

    return {
      year: START_YEAR,
      month: START_MONTH,
      turn: 1,
      playerDistrictId: playerDistrictId,
      humanFactionIds: [playerDistrictId],
      factions: factions,
      playerActionUsed: false,
      playerActionUsedByFaction: {},
      actionPoints: 2,
      actionPointsMax: 2,
      actionPointsByFaction: (function () {
        var points = {};
        points[playerDistrictId] = 2;
        return points;
      }()),
      scenario: scenario,
      difficulty: difficulty,
      cpuStrength: cpuStrength,
      cpuActionUsed: {},
      playerActionLog: [],
      cpuActionLog: [],
      news: [],
      timeline: [],
      statistics: [],
      achievements: {},
      financeHistory: financeHistory,
      diplomacy: diplomacy,
      territoryOwners: territoryOwners,
      gameOver: false,
      gameStatus: "playing"
    };
  }

  function recordFactionAction(state, factionId, cost, description) {
    if (!state || !Array.isArray(state.factions) || !state.financeHistory) {
      throw new Error("A valid game state is required to perform a faction action.");
    }
    if (!Number.isFinite(cost) || cost < 0 || typeof description !== "string" || !description) {
      throw new Error("A valid action cost and description are required.");
    }
    var faction = state.factions.find(function (item) {
      return item.id === factionId;
    });
    if (!faction || faction.funds < cost) {
      throw new Error("The faction does not exist or does not have enough funds.");
    }

    if (isPlayerFaction(state, factionId)) {
      state.playerActionUsedByFaction = state.playerActionUsedByFaction || {};
      if (hasPlayerUsedAction(state, factionId)) {
        throw new Error("The player's action for this month has already been used.");
      }
      state.playerActionUsedByFaction[factionId] = true;
      if (factionId === state.playerDistrictId) {
        state.playerActionUsed = true;
      }
    } else {
      state.cpuActionUsed = state.cpuActionUsed || {};
      if (state.cpuActionUsed[factionId]) {
        throw new Error("This CPU faction has already acted this month.");
      }
      state.cpuActionUsed[factionId] = true;
    }

    faction.funds -= cost;
    state.financeHistory[faction.id].push({
      year: state.year,
      month: state.month,
      type: "expense",
      amount: cost,
      description: description
    });
    return faction;
  }

  function recordPlayerAction(state, cost, description) {
    return recordFactionAction(state, state.playerDistrictId, cost, description);
  }

  function getDomesticOptions(state, factionId) {
    var actorId = factionId || state.playerDistrictId;
    var actor = state.factions.find(function (faction) {
      return faction.id === actorId;
    });
    if (!actor) {
      throw new Error("The acting faction does not exist.");
    }
    var actionUsed = isPlayerFaction(state, actorId)
      ? hasPlayerUsedAction(state, actorId)
      : Boolean(state.cpuActionUsed && state.cpuActionUsed[actorId]);

    return DOMESTIC_ACTIONS.map(function (action) {
      var currentValue = actor[action.stat];
      var actualIncrease = Math.min(action.increase, 100 - currentValue);
      var reason = "";
      if (actionUsed) {
        reason = "今月の行動は完了";
      } else if (isPlayerFaction(state, actorId) &&
                 getActionPoints(state, actorId) < (action.points || 1)) {
        reason = "行動ポイント不足";
      } else if (actualIncrease <= 0) {
        reason = "能力値の上限";
      } else if (actor.funds < action.cost) {
        reason = "資金不足";
      }

      return {
        id: action.id,
        name: action.name,
        cost: action.cost,
        points: action.points || 1,
        stat: action.stat,
        statName: action.statName,
        currentValue: currentValue,
        increase: actualIncrease,
        nextValue: currentValue + actualIncrease,
        available: reason === "",
        reason: reason
      };
    });
  }

  function applyDomesticAction(state, actionId, factionId) {
    if (!state || !Array.isArray(state.factions) || !state.financeHistory) {
      throw new Error("A valid game state is required to perform a domestic action.");
    }

    var actorId = factionId || state.playerDistrictId;
    var action = getDomesticOptions(state, actorId).find(function (option) {
      return option.id === actionId;
    });
    if (!action) {
      throw new Error("The requested domestic action does not exist.");
    }
    if (!action.available) {
      throw new Error(action.reason + "のため、この内政は実行できません。");
    }

    var actor = recordFactionAction(state, actorId, action.cost, action.name);
    actor[action.stat] = action.nextValue;
    if (action.militaryIncrease) {
      actor.military = Math.min(100, actor.military + action.militaryIncrease);
    }
    if (isPlayerFaction(state, actorId)) {
      spendActionPoints(state, actorId, action.points || 1);
    }

    return {
      name: action.name,
      statName: action.statName,
      oldValue: action.currentValue,
      newValue: action.nextValue,
      cost: action.cost,
      funds: actor.funds
    };
  }

  function getInvasionOption(state, targetTerritoryId, mapData, factionId) {
    if (!state || !Array.isArray(state.factions) || !state.territoryOwners ||
        !state.diplomacy || !mapData || !mapData[targetTerritoryId]) {
      throw new Error("A valid game state, target territory, and map are required for invasion.");
    }

    var actorId = factionId || state.playerDistrictId;
    var actor = state.factions.find(function (faction) {
      return faction.id === actorId;
    });
    var targetFactionId = state.territoryOwners[targetTerritoryId];
    var targetFaction = state.factions.find(function (faction) {
      return faction.id === targetFactionId;
    });
    var reason = "";
    if (!actor || !targetFaction) {
      reason = "支配勢力が存在しません";
    } else if (targetFaction.id === actor.id) {
      reason = "自勢力の領土です";
    } else {
      var isAdjacent = Object.keys(state.territoryOwners).some(function (territoryId) {
        return state.territoryOwners[territoryId] === actor.id &&
          mapData[territoryId].neighbors.indexOf(targetTerritoryId) !== -1;
      });
      if (!isAdjacent) {
        reason = "自勢力に隣接していません";
      }
    }

    var actionUsed = isPlayerFaction(state, actorId)
      ? hasPlayerUsedAction(state, actorId)
      : Boolean(state.cpuActionUsed && state.cpuActionUsed[actorId]);
    if (!reason && actionUsed) {
      reason = "今月の行動は完了";
    } else if (!reason && isPlayerFaction(state, actorId) &&
               getActionPoints(state, actorId) < 2) {
      reason = "行動ポイント不足";
    } else if (!reason && actor && actor.funds < INVASION_COST) {
      reason = "資金不足";
    }

    return {
      targetTerritoryId: targetTerritoryId,
      targetFactionId: targetFaction ? targetFaction.id : null,
      targetFactionName: targetFaction ? targetFaction.name : "",
      cost: INVASION_COST,
      available: reason === "",
      reason: reason
    };
  }

  function getDiplomacyKey(firstId, secondId) {
    return [firstId, secondId].sort().join("|");
  }

  function combatStrength(faction) {
    var populationBonus = Math.min(faction.population * 0.2, 7);
    var economyBonus = faction.economy * 0.05;
    var supportBonus = (faction.support - 50) * 0.1;
    return faction.military + populationBonus + economyBonus + supportBonus;
  }

  function roundedStrength(value) {
    return Math.round(value * 10) / 10;
  }

  function integrateFaction(state, attacker, defender) {
    var combinedPopulation = attacker.population + defender.population;
    ["economy", "military", "support"].forEach(function (stat) {
      attacker[stat] = Math.round(
        (attacker[stat] * attacker.population + defender[stat] * defender.population) /
        combinedPopulation
      );
    });
    attacker.population = combinedPopulation;
    attacker.funds += defender.funds;

    Object.keys(state.territoryOwners).forEach(function (territoryId) {
      if (state.territoryOwners[territoryId] === defender.id) {
        state.territoryOwners[territoryId] = attacker.id;
      }
    });

    var attackerHistory = state.financeHistory[attacker.id];
    var defenderHistory = state.financeHistory[defender.id];
    state.financeHistory[attacker.id] = attackerHistory.concat(defenderHistory).sort(function (first, second) {
      var monthDifference = first.year * 12 + first.month - second.year * 12 - second.month;
      if (monthDifference !== 0) {
        return monthDifference;
      }
      if (first.type === second.type) {
        return 0;
      }
      return first.type === "expense" ? -1 : 1;
    });
    delete state.financeHistory[defender.id];
    state.factions = state.factions.filter(function (faction) {
      return faction.id !== defender.id;
    });
    if (isPlayerFaction(state, defender.id)) {
      state.gameOver = true;
      state.gameStatus = "defeat";
    }
    Object.keys(state.diplomacy).forEach(function (key) {
      if (key.split("|").indexOf(defender.id) !== -1) {
        delete state.diplomacy[key];
      }
    });
    var playerTerritories = Object.keys(state.territoryOwners).filter(function (territoryId) {
      return state.territoryOwners[territoryId] === state.playerDistrictId;
    });
    if (playerTerritories.length === 0) {
      state.gameOver = true;
      state.gameStatus = "defeat";
    } else if (isPlayerFaction(state, attacker.id) && state.factions.length === 1) {
      state.gameOver = true;
      state.gameStatus = "victory";
    }
  }

  function applyInvasion(state, targetTerritoryId, mapData, factionId, randomSource, alliedDefensePower) {
    if (typeof factionId === "function") {
      randomSource = factionId;
      factionId = null;
    }
    var actorId = factionId || state.playerDistrictId;
    var option = getInvasionOption(state, targetTerritoryId, mapData, actorId);
    if (!option.available) {
      throw new Error(option.reason + "のため、この侵攻は実行できません。");
    }

    var attacker = state.factions.find(function (faction) {
      return faction.id === actorId;
    });
    var defender = state.factions.find(function (faction) {
      return faction.id === option.targetFactionId;
    });
    var random = typeof randomSource === "function" ? randomSource : Math.random;
    var attackRoll = random();
    if (!Number.isFinite(attackRoll) || attackRoll < 0 || attackRoll >= 1) {
      throw new Error("Battle random values must be between 0 and 1.");
    }

    var attackerPower = combatStrength(attacker) + (attackRoll * 6 - 3);
    var defenderPower = combatStrength(defender) + 10 + (alliedDefensePower || 0);
    var difference = attackerPower - defenderPower;
    var victory;
    if (difference >= 10) {
      victory = true;
    } else if (difference <= -10) {
      victory = false;
    } else {
      var tieRoll = random();
      if (!Number.isFinite(tieRoll) || tieRoll < 0 || tieRoll >= 1) {
        throw new Error("Battle random values must be between 0 and 1.");
      }
      victory = tieRoll < 0.5;
    }

    recordFactionAction(state, actorId, option.cost, defender.name + "への侵攻");
    if (isPlayerFaction(state, actorId)) {
      spendActionPoints(state, actorId, 2);
    }
    if (victory) {
      integrateFaction(state, attacker, defender);
    }

    return {
      victory: victory,
      attackerName: attacker.name,
      defenderName: defender.name,
      attackerPower: roundedStrength(attackerPower),
      defenderPower: roundedStrength(defenderPower),
      cost: option.cost,
      factionCount: state.factions.length
    };
  }

  function advanceMonth(state, allowNoAction) {
    if (!state || !Array.isArray(state.factions) || !state.financeHistory) {
      throw new Error("A valid game state is required to advance the month.");
    }
    if (!state.playerActionUsed && !allowNoAction) {
      throw new Error("Complete one available player action before advancing the month.");
    }

    var settledYear = state.year;
    var settledMonth = state.month;
    var totalIncome = 0;
    var playerIncome = 0;

    state.factions.forEach(function (faction) {
      var income = monthlyIncome(faction);
      faction.funds += income;
      state.financeHistory[faction.id].push({
        year: settledYear,
        month: settledMonth,
        type: "income",
        amount: income,
        description: "月間収入"
      });
      totalIncome += income;
      if (faction.id === state.playerDistrictId) {
        playerIncome = income;
      }
    });

    if (state.month === 12) {
      state.year += 1;
      state.month = 1;
    } else {
      state.month += 1;
    }
    state.turn += 1;
    state.playerActionUsed = false;
    state.playerActionUsedByFaction = {};
    state.cpuActionUsed = {};
    state.actionPoints = state.actionPointsMax || 2;
    state.actionPointsByFaction = state.actionPointsByFaction || {};
    (state.humanFactionIds || [state.playerDistrictId]).forEach(function (factionId) {
      state.actionPointsByFaction[factionId] = state.actionPointsMax || 2;
    });

    return {
      settledYear: settledYear,
      settledMonth: settledMonth,
      nextYear: state.year,
      nextMonth: state.month,
      totalIncome: totalIncome,
      playerIncome: playerIncome
    };
  }

  return {
    createState: createState,
    monthlyIncome: monthlyIncome,
    getDomesticOptions: getDomesticOptions,
    recordFactionAction: recordFactionAction,
    recordPlayerAction: recordPlayerAction,
    applyDomesticAction: applyDomesticAction,
    invasionCost: INVASION_COST,
    getInvasionOption: getInvasionOption,
    combatStrength: combatStrength,
    applyInvasion: applyInvasion,
    advanceMonth: advanceMonth
  };
}());

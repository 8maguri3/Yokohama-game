window.YOKOHAMA_GAME = (function () {
  "use strict";

  var START_YEAR = 2026;
  var START_MONTH = 1;
  function getBalance() {
    return window.YOKOHAMA_BALANCE || {
      actionPointsMax: 3,
      invasionCost: 2400,
      domesticCosts: {},
      income: {}
    };
  }

  var INVASION_COST = 2400;
  var DOMESTIC_ACTIONS = [
    { id: "economy", name: "経済振興", cost: 1600, stat: "economy", statName: "経済力", increase: 5 },
    { id: "military", name: "軍備増強", cost: 1400, stat: "military", statName: "軍事力", increase: 5 },
    { id: "welfare", name: "民生改善", cost: 1100, stat: "support", statName: "支持率", increase: 4 },
    { id: "commerce", name: "商業振興", cost: 1500, stat: "economy", statName: "経済力", increase: 7, points: 1 },
    { id: "industry", name: "工業開発", cost: 1800, stat: "economy", statName: "経済力", increase: 5, militaryIncrease: 3, points: 1 },
    { id: "education", name: "教育投資", cost: 1400, stat: "development", statName: "発展度", increase: 6, points: 1 },
    { id: "infrastructure", name: "インフラ整備", cost: 2000, stat: "transport", statName: "交通力", increase: 6, points: 1 },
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
    var balance = getBalance();
    var incomeConfig = balance.income || {};
    var income = Math.floor(
      district.population * (incomeConfig.populationFactor || 0.9) +
      district.economy * (incomeConfig.economyFactor || 0.75) +
      district.development * (incomeConfig.developmentFactor || 0.45) +
      district.support * (incomeConfig.supportFactor || 0.18)
    );
    var traitEffect = district.trait && district.trait.effect;
    if (traitEffect) {
      if (traitEffect.commerce) income += Math.floor(district.economy * traitEffect.commerce / 100);
      if (traitEffect.industry) income += Math.floor(district.economy * traitEffect.industry / 200);
      if (traitEffect.transport) income += Math.floor(district.transport * traitEffect.transport / 100);
    }
    if (district.id === "nishi") {
      income += incomeConfig.commerceBonus || 420;
    }
    if (district.support < 35) {
      income = Math.floor(income * 0.85);
    }
    return Math.max(300, income);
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
      actionPoints: getBalance().actionPointsMax,
      actionPointsMax: getBalance().actionPointsMax,
      actionPointsByFaction: (function () {
        var points = {};
        points[playerDistrictId] = getBalance().actionPointsMax;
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
    var isHuman = isPlayerFaction(state, actorId);
    var actionUsed = isHuman
      ? getActionPoints(state, actorId) <= 0
      : Boolean(state.cpuActionUsed && state.cpuActionUsed[actorId]);

    return DOMESTIC_ACTIONS.map(function (action) {
      var currentValue = actor[action.stat];
      var actualIncrease = Math.min(action.increase, 100 - currentValue);
      if (actor.id === "nishi" && action.id === "commerce" && actor.economy >= 85) {
        actualIncrease = Math.min(100 - currentValue, actualIncrease + 3);
      }
      if (actor.id === "nishi" && action.id === "economy" && actor.economy >= 85) {
        actualIncrease = Math.min(100 - currentValue, actualIncrease + 1);
      }
      if (actor.id === "sakae" && action.id === "welfare") {
        actualIncrease = Math.min(100 - currentValue, actualIncrease + 2);
      }
      var cost = getBalance().domesticCosts[action.id] || action.cost;
      var reason = "";
      if (actionUsed) {
        reason = "今月の行動は完了";
      } else if (isHuman &&
                 getActionPoints(state, actorId) < (action.points || 1)) {
        reason = "行動ポイント不足";
      } else if (actualIncrease <= 0) {
        reason = "能力値の上限";
      } else if (actor.funds < cost) {
        reason = "資金不足";
      }

      return {
        id: action.id,
        name: action.name,
        cost: cost,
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
      ? getActionPoints(state, actorId) <= 0
      : Boolean(state.cpuActionUsed && state.cpuActionUsed[actorId]);
    if (!reason && actionUsed) {
      reason = "今月の行動は完了";
    } else if (!reason && isPlayerFaction(state, actorId) &&
               getActionPoints(state, actorId) < 2) {
      reason = "行動ポイント不足";
    } else if (!reason && actor &&
               actor.funds < (getBalance().invasionCost || INVASION_COST)) {
      reason = "資金不足";
    }

    return {
      targetTerritoryId: targetTerritoryId,
      targetFactionId: targetFaction ? targetFaction.id : null,
      targetFactionName: targetFaction ? targetFaction.name : "",
      cost: getBalance().invasionCost || INVASION_COST,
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

  function getCombatStrength(state, faction, isDefender, alliedDefensePower) {
    var balance = getBalance();
    var defense = balance.war ? balance.war.defenseBase : 2;
    var result = combatStrength(faction);
    result += faction.economy * 0.02 + faction.stability * 0.035 +
      faction.transport * 0.018;
    result += faction.support < 45 ? -4 : 0;
    result += faction.funds < 3000 ? -3 : 0;
    result -= Math.max(0, faction.military - 75) * 0.04;
    if (isDefender) {
      result += defense;
      if (faction.id === "sakae") {
        result += balance.sakae.defenseBonus;
      }
    }
    if (alliedDefensePower) {
      result += alliedDefensePower;
    }
    return result;
  }

  function roundedStrength(value) {
    return Math.round(value * 10) / 10;
  }

  function integrateTerritory(state, targetTerritoryId, attacker, defender) {
    state.territoryOwners[targetTerritoryId] = attacker.id;

    var targetCount = Object.keys(state.territoryOwners).filter(function (territoryId) {
      return state.territoryOwners[territoryId] === defender.id;
    }).length;

    if (targetCount === 0) {
      state.factions = state.factions.filter(function (faction) {
        return faction.id !== defender.id;
      });
      delete state.financeHistory[defender.id];
      Object.keys(state.diplomacy).forEach(function (key) {
        if (key.split("|").indexOf(defender.id) !== -1) {
          delete state.diplomacy[key];
        }
      });
    }

    if (isPlayerFaction(state, defender.id) && targetCount === 0) {
      state.gameOver = true;
      state.gameStatus = "defeat";
    }

    var attackerTerritories = Object.keys(state.territoryOwners).filter(function (territoryId) {
      return state.territoryOwners[territoryId] === attacker.id;
    }).length;
    var humanSurvives = state.humanFactionIds ? state.humanFactionIds.some(function (factionId) {
      return state.factions.some(function (faction) { return faction.id === factionId; });
    }) : Boolean(attackerTerritories);

    if (state.factions.length === 1) {
      state.gameOver = true;
      state.gameStatus = isPlayerFaction(state, state.factions[0].id) ? "victory" : "defeat";
    } else if (!humanSurvives) {
      state.gameOver = true;
      state.gameStatus = "defeat";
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

    var randomRange = getBalance().war ? getBalance().war.randomRange : 5;
    var attackerPower = getCombatStrength(state, attacker, false) +
      (attackRoll * randomRange - randomRange / 2);
    var defenderPower = getCombatStrength(
      state,
      defender,
      true,
      alliedDefensePower
    );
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
    var warBalance = getBalance().war;
    attacker.military = Math.max(30, attacker.military -
      (victory ? warBalance.attackerMilitaryLoss : warBalance.attackerMilitaryLoss + 2));
    attacker.support = Math.max(0, attacker.support - warBalance.supportLoss);
    attacker.stability = Math.max(0, attacker.stability - warBalance.stabilityLoss);
    attacker.economy = Math.max(35, attacker.economy - warBalance.economyLoss);
    defender.military = Math.max(30, defender.military -
      (victory ? warBalance.defenderMilitaryLoss + 2 : warBalance.defenderMilitaryLoss));
    defender.support = Math.max(0, defender.support -
      (defender.id === "sakae"
        ? Math.max(1, warBalance.supportLoss - getBalance().sakae.warSupportLossReduction)
        : warBalance.supportLoss));
    defender.stability = Math.max(0, defender.stability -
      (defender.id === "sakae" ? 1 : warBalance.stabilityLoss));
    if (victory) {
      integrateTerritory(state, targetTerritoryId, attacker, defender);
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
      var maintenance = Math.floor(
        faction.military * 7 +
        faction.population * 2 +
        Math.max(0, faction.military - 70) * 3
      );
      faction.funds += income - maintenance;
      state.financeHistory[faction.id].push({
        year: settledYear,
        month: settledMonth,
        type: "expense",
        amount: maintenance,
        description: "軍事・行政維持費"
      });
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
      if (faction.id === "sakae") {
        faction.support = Math.min(100, faction.support + 1);
        faction.stability = Math.min(100, faction.stability + 1);
      } else if (faction.support < 55) {
        faction.support = Math.min(55, faction.support + 1);
      }
      faction.support = faction.support > 100 ? 100 : faction.support;
      faction.support = faction.support < 0 ? 0 : faction.support;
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
    state.actionPoints = state.actionPointsMax || getBalance().actionPointsMax;
    state.actionPointsByFaction = state.actionPointsByFaction || {};
    (state.humanFactionIds || [state.playerDistrictId]).forEach(function (factionId) {
      state.actionPointsByFaction[factionId] =
        state.actionPointsMax || getBalance().actionPointsMax;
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
    invasionCost: getBalance().invasionCost || INVASION_COST,
    getInvasionOption: getInvasionOption,
    combatStrength: combatStrength,
    getCombatStrength: getCombatStrength,
    applyInvasion: applyInvasion,
    advanceMonth: advanceMonth
  };
}());

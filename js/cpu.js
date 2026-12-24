window.YOKOHAMA_CPU = (function () {
  "use strict";

  function getRandomValue(randomSource) {
    var value = randomSource();
    if (!Number.isFinite(value) || value < 0 || value >= 1) {
      throw new Error("CPU random values must be between 0 and 1.");
    }
    return value;
  }

  function shuffle(items, randomSource) {
    for (var index = items.length - 1; index > 0; index -= 1) {
      var swapIndex = Math.floor(getRandomValue(randomSource) * (index + 1));
      var current = items[index];
      items[index] = items[swapIndex];
      items[swapIndex] = current;
    }
    return items;
  }

  function getNeighborTerritories(state, factionId, mapData) {
    var territories = [];
    Object.keys(state.territoryOwners).forEach(function (territoryId) {
      if (state.territoryOwners[territoryId] !== factionId) {
        return;
      }
      mapData[territoryId].neighbors.forEach(function (neighborId) {
        if (state.territoryOwners[neighborId] !== factionId) {
          territories.push(neighborId);
        }
      });
    });
    return territories;
  }

  function getNeighborFactions(state, factionId, mapData) {
    var factionIds = {};
    getNeighborTerritories(state, factionId, mapData).forEach(function (territoryId) {
      var ownerId = state.territoryOwners[territoryId];
      if (ownerId && ownerId !== factionId) {
        factionIds[ownerId] = true;
      }
    });
    return Object.keys(factionIds).map(function (id) {
      return state.factions.find(function (faction) {
        return faction.id === id;
      });
    }).filter(Boolean);
  }

  function getAvailableDiplomacyAction(state, actor, target, actionId) {
    return window.YOKOHAMA_DIPLOMACY.getActions(state, target.id, actor.id).find(function (action) {
      return action.id === actionId && action.available;
    });
  }

  function chooseAction(state, actor, mapData) {
    var neighbors = getNeighborFactions(state, actor.id, mapData);
    var territories = getNeighborTerritories(state, actor.id, mapData);
    var invasionTargets = territories.map(function (territoryId) {
      var option = window.YOKOHAMA_GAME.getInvasionOption(state, territoryId, mapData, actor.id);
      var defender = state.factions.find(function (faction) {
        return faction.id === option.targetFactionId;
      });
      if (!option.available || !defender) {
        return null;
      }
      return {
        territoryId: territoryId,
        difference: window.YOKOHAMA_GAME.combatStrength(actor) -
          window.YOKOHAMA_GAME.combatStrength(defender) - 10
      };
    }).filter(Boolean).sort(function (first, second) {
      return second.difference - first.difference;
    });
    if (invasionTargets.length && invasionTargets[0].difference >= -2) {
      return { type: "invasion", territoryId: invasionTargets[0].territoryId };
    }

    var domesticOptions = window.YOKOHAMA_GAME.getDomesticOptions(state, actor.id);
    function domesticAction(actionId) {
      var action = domesticOptions.find(function (option) {
        return option.id === actionId && option.available;
      });
      return action ? { type: "domestic", actionId: action.id } : null;
    }

    if (actor.funds < 3000) {
      var economyForFunds = domesticAction("economy");
      if (economyForFunds) {
        return economyForFunds;
      }
    }
    if (actor.military < 60) {
      var militaryForDefense = domesticAction("military");
      if (militaryForDefense) {
        return militaryForDefense;
      }
    }

    var warTargets = neighbors.map(function (target) {
      var relation = window.YOKOHAMA_DIPLOMACY.getRelation(state, actor.id, target.id);
      var declaration = getAvailableDiplomacyAction(state, actor, target, "declareWar");
      return {
        target: target,
        declaration: declaration,
        difference: window.YOKOHAMA_GAME.combatStrength(actor) -
          window.YOKOHAMA_GAME.combatStrength(target) - 10,
        atWar: Boolean(relation && relation.atWar)
      };
    }).filter(function (candidate) {
      return candidate.declaration && candidate.difference >= 8 && !candidate.atWar;
    }).sort(function (first, second) {
      return second.difference - first.difference;
    });
    if (warTargets.length) {
      return {
        type: "diplomacy",
        targetId: warTargets[0].target.id,
        actionId: "declareWar"
      };
    }

    var allianceTargets = neighbors.filter(function (target) {
      var relation = window.YOKOHAMA_DIPLOMACY.getRelation(state, actor.id, target.id);
      return relation && relation.friendship >= 70 &&
        getAvailableDiplomacyAction(state, actor, target, "alliance");
    }).sort(function (first, second) {
      return window.YOKOHAMA_DIPLOMACY.getRelation(state, actor.id, second.id).friendship -
        window.YOKOHAMA_DIPLOMACY.getRelation(state, actor.id, first.id).friendship;
    });
    if (allianceTargets.length) {
      return {
        type: "diplomacy",
        targetId: allianceTargets[0].id,
        actionId: "alliance"
      };
    }

    var threatenedNeighbors = neighbors.filter(function (target) {
      var relation = window.YOKOHAMA_DIPLOMACY.getRelation(state, actor.id, target.id);
      return relation && !relation.atWar && target.military > actor.military &&
        getAvailableDiplomacyAction(state, actor, target, "nonAggression");
    }).sort(function (first, second) {
      return second.military - first.military;
    });
    if (threatenedNeighbors.length) {
      return {
        type: "diplomacy",
        targetId: threatenedNeighbors[0].id,
        actionId: "nonAggression"
      };
    }

    if (actor.economy < 80) {
      var economyForGrowth = domesticAction("economy");
      if (economyForGrowth) {
        return economyForGrowth;
      }
    }

    var friendshipTargets = neighbors.filter(function (target) {
      var relation = window.YOKOHAMA_DIPLOMACY.getRelation(state, actor.id, target.id);
      return relation && relation.friendship < 70 &&
        getAvailableDiplomacyAction(state, actor, target, "friendship");
    }).sort(function (first, second) {
      return window.YOKOHAMA_DIPLOMACY.getRelation(state, actor.id, first.id).friendship -
        window.YOKOHAMA_DIPLOMACY.getRelation(state, actor.id, second.id).friendship;
    });
    if (friendshipTargets.length) {
      return {
        type: "diplomacy",
        targetId: friendshipTargets[0].id,
        actionId: "friendship"
      };
    }

    if (actor.military < 80) {
      var militaryGrowth = domesticAction("military");
      if (militaryGrowth) {
        return militaryGrowth;
      }
    }
    if (actor.support < 55) {
      var welfare = domesticAction("welfare");
      if (welfare) {
        return welfare;
      }
    }

    return domesticAction("economy") ||
      domesticAction("military") ||
      domesticAction("welfare");
  }

  function makeInvasionLog(actor, target, result, intervention) {
    return {
      type: "invasion",
      actorName: actor.name,
      targetName: target.name,
      victory: result.victory,
      intervened: intervention === true
    };
  }

  function makeProgressResult(state, progress, pending) {
    if (progress.pendingAlliance) {
      state.pendingAllianceRequest = progress.pendingAlliance;
      return {
        pendingAlliance: true,
        request: progress.pendingAlliance,
        actions: progress.actions
      };
    }
    if (pending) {
      return {
        pendingIntervention: true,
        request: pending,
        actions: progress.actions
      };
    }
    if (state.gameOver) {
      delete state.cpuTurnProgress;
      return { pendingIntervention: false, gameOver: true, actions: progress.actions };
    }
    delete state.cpuTurnProgress;
    return { pendingIntervention: false, gameOver: false, actions: progress.actions };
  }

  function continueTurn(state, mapData, randomSource) {
    var progress = state.cpuTurnProgress;
    while (progress.nextIndex < progress.order.length) {
      if (state.gameOver) {
        return makeProgressResult(state, progress, null);
      }
      var actorId = progress.order[progress.nextIndex];
      progress.nextIndex += 1;
      var actor = state.factions.find(function (faction) {
        return faction.id === actorId;
      });
      if (!actor) {
        continue;
      }

      var choice = chooseAction(state, actor, mapData);
      if (!choice) {
        continue;
      }
      if (choice.type === "domestic") {
        var domestic = window.YOKOHAMA_GAME.applyDomesticAction(state, choice.actionId, actor.id);
        progress.actions.push({
          type: "domestic",
          actorName: actor.name,
          actionName: domestic.name
        });
      } else if (choice.type === "diplomacy") {
        var diplomatic;
        if (choice.actionId === "alliance") {
          diplomatic = window.YOKOHAMA_DIPLOMACY.requestAlliance(
            state,
            actor.id,
            choice.targetId
          );
        } else {
          diplomatic = window.YOKOHAMA_DIPLOMACY.applyAction(
            state,
            choice.targetId,
            choice.actionId,
            actor.id
          );
        }
        var diplomaticTarget = state.factions.find(function (faction) {
          return faction.id === choice.targetId;
        });
        if (diplomatic.status === "pending") {
          progress.pendingAlliance = diplomatic.request;
          progress.actions.push({
            type: "diplomacy",
            actorName: actor.name,
            targetName: diplomaticTarget.name,
            actionName: "同盟を申請"
          });
          return makeProgressResult(state, progress, null);
        } else if (diplomatic.status === "rejected") {
          progress.actions.push({
            type: "diplomacy",
            actorName: actor.name,
            targetName: diplomaticTarget.name,
            actionName: "同盟申請を拒否されました"
          });
        } else {
          progress.actions.push({
            type: "diplomacy",
            actorName: actor.name,
            targetName: diplomaticTarget.name,
            actionName: diplomatic.result ? diplomatic.result.name : diplomatic.name
          });
        }
      } else if (choice.type === "invasion") {
        var targetFactionId = state.territoryOwners[choice.territoryId];
        var target = state.factions.find(function (faction) {
          return faction.id === targetFactionId;
        });
        var alliance = window.YOKOHAMA_DIPLOMACY.getRelation(
          state,
          state.playerDistrictId,
          target.id
        );
        if (alliance && alliance.allianceMonths > 0) {
          var territory = window.YOKOHAMA_DISTRICTS.find(function (district) {
            return district.id === choice.territoryId;
          });
          progress.pending = {
            actorId: actor.id,
            actorName: actor.name,
            targetFactionId: target.id,
            targetName: target.name,
            territoryId: choice.territoryId,
            territoryName: territory ? territory.name : target.name
          };
          return makeProgressResult(state, progress, progress.pending);
        }

        var battle = window.YOKOHAMA_GAME.applyInvasion(
          state,
          choice.territoryId,
          mapData,
          actor.id,
          randomSource
        );
        progress.actions.push(makeInvasionLog(actor, target, battle, false));
      }
    }
    return makeProgressResult(state, progress, null);
  }

  function runTurn(state, mapData, randomSource) {
    if (!state || !Array.isArray(state.factions) || !mapData) {
      throw new Error("A valid game state and map are required for CPU turns.");
    }
    if (!state.cpuTurnProgress) {
      var random = randomSource || Math.random;
      var order = state.factions.filter(function (faction) {
        return (state.humanFactionIds || [state.playerDistrictId]).indexOf(faction.id) === -1;
      }).map(function (faction) {
        return faction.id;
      });
      state.cpuTurnProgress = {
        order: shuffle(order, random),
        nextIndex: 0,
        actions: [],
        pending: null
      };
    }
    return continueTurn(state, mapData, randomSource || Math.random);
  }

  function resolveIntervention(state, mapData, shouldJoin, randomSource, playerFactionId) {
    var progress = state && state.cpuTurnProgress;
    var pending = progress && progress.pending;
    if (!pending) {
      throw new Error("There is no pending allied intervention.");
    }

    var actingPlayerId = playerFactionId || state.playerDistrictId;
    var player = state.factions.find(function (faction) {
      return faction.id === actingPlayerId;
    });
    var relation = window.YOKOHAMA_DIPLOMACY.getRelation(
      state,
      actingPlayerId,
      pending.targetFactionId
    );
    if (!player || !relation || relation.allianceMonths <= 0) {
      throw new Error("The attacked faction is no longer a valid ally.");
    }
    if (!shouldJoin) {
      relation.friendship = Math.max(0, relation.friendship - 10);
    }

    var actor = state.factions.find(function (faction) {
      return faction.id === pending.actorId;
    });
    var target = state.factions.find(function (faction) {
      return faction.id === pending.targetFactionId;
    });
    var battle = window.YOKOHAMA_GAME.applyInvasion(
      state,
      pending.territoryId,
      mapData,
      pending.actorId,
      randomSource || Math.random,
      shouldJoin ? window.YOKOHAMA_GAME.combatStrength(player) : 0
    );
    progress.actions.push(makeInvasionLog(actor, target, battle, shouldJoin));
    progress.pending = null;
    return continueTurn(state, mapData, randomSource || Math.random);
  }

  return {
    runTurn: runTurn,
    resolveIntervention: resolveIntervention
  };
}());

window.YOKOHAMA_BALANCE = (function () {
  "use strict";

  return {
    actionPointsMax: 3,
    invasionCost: 2400,
    invasionPoints: 2,
    domesticPoints: 1,
    diplomacyPoints: 1,
    domesticCosts: {
      economy: 1600,
      military: 1400,
      welfare: 1100,
      commerce: 1500,
      industry: 1800,
      education: 1400,
      infrastructure: 2000,
      taxCut: 800
    },
    diplomacyCosts: {
      friendship: 500,
      alliance: 1400,
      nonAggression: 900,
      breakAlliance: 500,
      breakNonAggression: 500,
      declareWar: 900
    },
    war: {
      defenseBase: 2,
      randomRange: 5,
      costScale: 0.35,
      attackerMilitaryLoss: 3,
      defenderMilitaryLoss: 2,
      supportLoss: 4,
      stabilityLoss: 2,
      economyLoss: 1
    },
    income: {
      populationFactor: 0.9,
      economyFactor: 0.75,
      developmentFactor: 0.45,
      supportFactor: 0.18,
      commerceBonus: 420
    },
    nishi: {
      fundsBonus: 2000,
      economyBonus: 5,
      commerceBonus: 8,
      investmentBonus: 1
    },
    sakae: {
      stabilityBonus: 6,
      supportBonus: 3,
      defenseBonus: 5,
      warSupportLossReduction: 2
    }
  };
}());

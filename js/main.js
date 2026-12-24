(function () {
  "use strict";

  var districts = window.YOKOHAMA_DISTRICTS;
  var mapData = window.YOKOHAMA_MAP_DATA;
  var layer = document.getElementById("district-layer");
  var map = document.getElementById("district-map");
  var titleScreen = document.getElementById("title-screen");
  var gameScreen = document.getElementById("game-screen");
  var mode = "title";
  var activeTab = "map";
  var onlineSetupMode = null;
  var onlineRoomCode = null;
  var onlineRoom = null;
  var onlinePollTimer = null;
  var onlineResolving = false;
  var onlineSubmitting = false;
  var selectedDistrictId = null;
  var playerDistrictId = null;
  var gameState = null;
  var SAVE_KEY = "yokohama_war_save_v2";
  var LEGACY_SAVE_KEY = "yokohama_war_save_v1";

  function makeSvgElement(tagName, attributes) {
    var element = document.createElementNS("http://www.w3.org/2000/svg", tagName);
    Object.keys(attributes).forEach(function (name) {
      element.setAttribute(name, attributes[name]);
    });
    return element;
  }

  function renderMap() {
    districts.forEach(function (district) {
      var geometry = mapData[district.id];
      var group = makeSvgElement("g", {
        "class": "district",
        "data-district-id": district.id,
        "data-neighbors": geometry.neighbors.join(" "),
        "tabindex": "0",
        "role": "button",
        "aria-pressed": "false"
      });
      var polygon = makeSvgElement("path", {
        "class": "district-polygon",
        "d": geometry.path,
        "fill-rule": "evenodd",
        "fill": district.color
      });
      var label = makeSvgElement("text", {
        "class": "district-label",
        "x": geometry.label[0],
        "y": geometry.label[1]
      });
      label.textContent = district.shortName;

      group.appendChild(polygon);
      group.appendChild(label);
      layer.appendChild(group);
    });
    document.getElementById("district-count").textContent = String(districts.length);
  }

  function getOwnerFaction(territoryId) {
    if (!gameState) {
      return districts.find(function (item) { return item.id === territoryId; });
    }
    var ownerId = gameState.territoryOwners[territoryId];
    return gameState.factions.find(function (faction) {
      return faction.id === ownerId;
    });
  }

  function saveGame(showMessage) {
    if (!gameState) {
      return false;
    }

    try {
      var saveData = {
        version: 2,
        savedAt: new Date().toISOString(),
        playerDistrictId: playerDistrictId,
        selectedDistrictId: selectedDistrictId,
        onlineRoom: onlineRoom ? {
          code: onlineRoom.code,
          role: onlineRoom.role,
          factionId: onlineRoom.factionId,
          hostFactionId: onlineRoom.hostFactionId
        } : null,
        state: gameState
      };
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(saveData));
      window.localStorage.removeItem(LEGACY_SAVE_KEY);
      var loadButton = document.getElementById("load-game");
      if (loadButton) {
        loadButton.disabled = false;
      }
      if (showMessage) {
        document.getElementById("turn-message").textContent =
          "ゲームをブラウザーに保存しました。";
      }
      return true;
    } catch (error) {
      if (showMessage) {
        document.getElementById("turn-message").textContent =
          "保存に失敗しました。ブラウザーのストレージ設定を確認してください。";
      }
      return false;
    }
  }

  function validateSaveData(saveData) {
    if (!saveData || (saveData.version !== 1 && saveData.version !== 2) || !saveData.state) {
      return false;
    }
    var state = saveData.state;
    if (!Array.isArray(state.factions) || !state.diplomacy ||
        !state.territoryOwners || !state.financeHistory ||
        !Number.isInteger(state.year) || !Number.isInteger(state.month)) {
      return false;
    }
    if (state.month < 1 || state.month > 12) {
      return false;
    }
    if (!state.factions.some(function (faction) {
      return faction.id === saveData.playerDistrictId;
    })) {
      return false;
    }
    Object.keys(state.territoryOwners).forEach(function (territoryId) {
      if (!districts.some(function (district) {
        return district.id === territoryId;
      })) {
        throw new Error("Unknown territory in save data.");
      }
      var ownerId = state.territoryOwners[territoryId];
      if (!state.factions.some(function (faction) {
        return faction.id === ownerId;
      })) {
        throw new Error("Unknown territory owner in save data.");
      }
    });
    return true;
  }

  function loadGame() {
    var savedText = window.localStorage.getItem(SAVE_KEY) ||
      window.localStorage.getItem(LEGACY_SAVE_KEY);
    if (!savedText) {
      var loadButton = document.getElementById("load-game");
      if (loadButton) {
        loadButton.disabled = true;
      }
      return;
    }

    try {
      var saveData = JSON.parse(savedText);
      if (saveData.version === 1) {
        saveData.version = 2;
        saveData.state.actionPoints = saveData.state.actionPoints || 3;
        saveData.state.actionPointsMax = saveData.state.actionPointsMax || 3;
        saveData.state.scenario = saveData.state.scenario || "independent";
        saveData.state.difficulty = saveData.state.difficulty || "normal";
        saveData.state.cpuStrength = saveData.state.cpuStrength || "normal";
        saveData.state.playerActionLog = saveData.state.playerActionLog || [];
        saveData.state.cpuActionLog = saveData.state.cpuActionLog || [];
        saveData.state.gameStatus = saveData.state.gameStatus || "playing";
        saveData.state.news = saveData.state.news || [];
        saveData.state.timeline = saveData.state.timeline || [];
      }
      if (!validateSaveData(saveData)) {
        throw new Error("Invalid save data.");
      }

      gameState = saveData.state;
      gameState.news = gameState.news || [];
      gameState.timeline = gameState.timeline || [];
      gameState.actionPointsMax = gameState.actionPointsMax || 3;
      if (gameState.actionPointsMax < 3) {
        gameState.actionPointsMax = 3;
      }
      gameState.actionPointsByFaction = gameState.actionPointsByFaction || {};
      gameState.actionPointsByFaction[playerDistrictId] =
        gameState.actionPointsByFaction[playerDistrictId] || gameState.actionPointsMax;
      playerDistrictId = saveData.playerDistrictId;
      selectedDistrictId = saveData.selectedDistrictId &&
        districts.some(function (district) {
          return district.id === saveData.selectedDistrictId;
        })
        ? saveData.selectedDistrictId
        : playerDistrictId;
      if (saveData.onlineRoom && saveData.onlineRoom.code) {
        onlineRoom = {
          code: saveData.onlineRoom.code,
          role: saveData.onlineRoom.role,
          factionId: playerDistrictId,
          hostFactionId: saveData.onlineRoom.hostFactionId,
          userId: null,
          turn: gameState.turn,
          orders: {}
        };
      }
      mode = "playing";
      titleScreen.hidden = true;
      gameScreen.hidden = false;

      var playerDistrict = gameState.factions.find(function (faction) {
        return faction.id === playerDistrictId;
      });
      document.getElementById("month-badge").hidden = false;
      document.getElementById("game-date").textContent =
        gameState.year + "年" + gameState.month + "月";
      updateActionPoints();
      document.getElementById("map-heading").textContent = "ロードしたゲーム";
      document.getElementById("phase-copy").textContent =
        playerDistrict.name + "を率いるゲームをロードしました。";
      document.getElementById("phase-badge-text").textContent =
        "プレイヤー: " + playerDistrict.shortName;
      document.getElementById("phase-badge").setAttribute(
        "aria-label",
        "プレイヤー勢力 " + playerDistrict.name
      );
      document.getElementById("player-legend").hidden = false;
      document.getElementById("district-count-label").textContent = "残存勢力";
      document.getElementById("action-points-badge").hidden = false;
      updateActionPoints();
      document.getElementById("game-tabs").hidden = false;
      document.getElementById("action-points-badge").hidden = false;
      document.getElementById("action-points-badge").textContent =
        "行動P " + gameState.actionPoints + "/" + gameState.actionPointsMax;
      document.getElementById("game-tabs").hidden = false;
      document.getElementById("detail-footer-text").textContent = "あなたが率いるプレイヤー勢力";
      document.getElementById("start-game").hidden = true;
      document.getElementById("domestic-panel").hidden = false;
      document.getElementById("diplomacy-panel").hidden = false;
      document.getElementById("invasion-panel").hidden = false;
      document.getElementById("turn-controls").hidden = false;
      document.getElementById("domestic-heading").textContent =
        playerDistrict.name + "の今月の行動";
      document.getElementById("turn-message").textContent =
        "保存データをロードしました。";
      if (!gameState.playerActionLog) {
        gameState.playerActionLog = [];
      }
      if (!gameState.cpuActionLog) {
        gameState.cpuActionLog = [];
      }
      renderPlayerLog();
      renderCpuLog([]);
      renderNews();
      setActiveTab("domestic");
      if (gameState.cpuTurnProgress && gameState.cpuTurnProgress.pending) {
        renderIntervention(gameState.cpuTurnProgress.pending);
        document.getElementById("phase-copy").textContent =
          "同盟国が攻撃されたため、参戦するか選択してください。";
        document.getElementById("turn-message").textContent =
          "参戦確認を再表示しています。";
      }
      if (gameState.pendingAllianceRequest) {
        renderAllianceRequest(gameState.pendingAllianceRequest);
      }
      updateDetails(districts.find(function (district) {
        return district.id === selectedDistrictId;
      }));
      saveGame(false);
      if (saveData.onlineRoom && saveData.onlineRoom.code) {
        restoreOnlineRoom(saveData.onlineRoom);
      }
    } catch (error) {
      window.localStorage.removeItem(SAVE_KEY);
      window.localStorage.removeItem(LEGACY_SAVE_KEY);
      var button = document.getElementById("load-game");
      if (button) {
        button.disabled = true;
      }
      document.getElementById("load-hint").textContent =
        "セーブデータが壊れているため削除しました。";
    }
  }

  function updateMapSelection() {
    layer.querySelectorAll(".district").forEach(function (group) {
      var id = group.getAttribute("data-district-id");
      var district = districts.find(function (item) {
        return item.id === id;
      });
      var owner = getOwnerFaction(id);
      var isSelected = id === selectedDistrictId;
      var isPlayer = owner && owner.id === playerDistrictId;
      var relation = gameState && !isPlayer
        ? (owner ? window.YOKOHAMA_DIPLOMACY.getRelation(gameState, playerDistrictId, owner.id) : null)
        : null;
      var faction = mode === "playing"
        ? (isPlayer ? "プレイヤー勢力" : owner ? owner.name + "勢力" : "消滅勢力")
        : "独立勢力";

      group.classList.toggle("is-selected", isSelected);
      group.classList.toggle("is-player", isPlayer);
      group.classList.toggle("is-hostile", Boolean(relation && relation.atWar));
      group.classList.toggle("is-ally", Boolean(relation && relation.allianceMonths > 0));
      group.querySelector(".district-polygon").setAttribute("fill", owner ? owner.color : district.color);
      group.setAttribute("aria-pressed", String(isSelected));
      group.setAttribute(
        "aria-label",
        district.name + "、" + faction + "、隣接区 " + mapData[id].neighbors.length + "区"
      );
    });
    document.getElementById("district-count").textContent = String(
      gameState ? gameState.factions.length : districts.length
    );
    document.getElementById("district-count-label").textContent =
      mode === "playing" ? "残存勢力" : "独立勢力";
    document.getElementById("district-legend-label").textContent =
      mode === "playing" ? "支配勢力" : "独立勢力";
    document.getElementById("map-caption").textContent =
      mode === "playing" ? "色は支配勢力を表示" : "各行政区が1勢力";
  }

  function updateDetails(district) {
    var isPlaying = mode === "playing";
    var owner = getOwnerFaction(district.id);
    var isPlayer = isPlaying && owner && owner.id === playerDistrictId;
    var displayedDistrict = isPlaying ? owner : district;
    if (!displayedDistrict) {
      displayedDistrict = district;
    }

    document.getElementById("detail-name").textContent = district.name;
    document.getElementById("faction-status-text").textContent = isPlaying
      ? (isPlayer ? "プレイヤー勢力" : owner ? owner.name + "勢力" : "消滅勢力")
      : "開始候補";
    document.getElementById("detail-hint").textContent = isPlaying
      ? (isPlayer
        ? "あなたの勢力がこの区を支配しています。"
        : owner ? owner.name + "勢力がこの区を支配しています。" : "この区の支配勢力は存在しません。")
      : "初期ステータスを確認し、この区でゲームを開始できます。";
    document.getElementById("district-stats").hidden = false;
    document.getElementById("stat-population").textContent = displayedDistrict.population.toFixed(1);
    document.getElementById("stat-funds").textContent = displayedDistrict.funds.toLocaleString("ja-JP");
    document.getElementById("stat-economy").textContent = String(displayedDistrict.economy);
    document.getElementById("stat-military").textContent = String(displayedDistrict.military);
    document.getElementById("stat-support").textContent = String(displayedDistrict.support);
    document.getElementById("stat-development").textContent = String(displayedDistrict.development);
    document.getElementById("stat-stability").textContent = String(displayedDistrict.stability);
    document.getElementById("stat-transport").textContent = String(displayedDistrict.transport);
    document.getElementById("stat-trait").textContent =
      displayedDistrict.trait ? displayedDistrict.trait.name : "なし";
    document.getElementById("stat-monthly-income").textContent =
      window.YOKOHAMA_GAME.monthlyIncome(displayedDistrict).toLocaleString("ja-JP");
    var maintenance = Math.floor(
      displayedDistrict.military * 7 +
      displayedDistrict.population * 2 +
      Math.max(0, displayedDistrict.military - 70) * 3
    );
    var monthlyIncome = window.YOKOHAMA_GAME.monthlyIncome(displayedDistrict);
    document.getElementById("stat-maintenance").textContent =
      maintenance.toLocaleString("ja-JP");
    document.getElementById("stat-monthly-expense").textContent =
      maintenance.toLocaleString("ja-JP");
    document.getElementById("stat-monthly-net").textContent =
      (monthlyIncome - maintenance).toLocaleString("ja-JP");
    document.getElementById("detail-footer-text").textContent = isPlaying
      ? (isPlayer ? "プレイヤー勢力" : "CPU勢力")
      : "初期状態では全18区が独立";

    var history = gameState ? gameState.financeHistory[owner.id] : [];
    var historyPanel = document.getElementById("finance-history-panel");
    var historyList = document.getElementById("finance-history-list");
    historyList.textContent = "";
    history.slice(-8).reverse().forEach(function (entry) {
      var item = document.createElement("li");
      var sign = entry.type === "expense" ? "-" : "+";
      item.textContent = entry.year + "年" + entry.month + "月　" +
        entry.description + " " + sign + entry.amount.toLocaleString("ja-JP") + " G";
      historyList.appendChild(item);
    });
    historyPanel.hidden = history.length === 0;

    var relationshipPanel = document.getElementById("relationship-panel");
    relationshipPanel.hidden = !isPlaying || isPlayer;
    if (isPlaying && !isPlayer) {
      var relation = window.YOKOHAMA_DIPLOMACY.getRelation(
        gameState,
        playerDistrictId,
        owner.id
      );
      var friendshipMeter = document.querySelector(".friendship-meter");
      document.getElementById("friendship-value").textContent = String(relation.friendship);
      friendshipMeter.setAttribute("aria-valuenow", String(relation.friendship));
      document.getElementById("friendship-meter-fill").style.width = relation.friendship + "%";
      var statuses = [];
      if (relation.atWar) {
        statuses.push("戦争中");
      }
      if (relation.allianceMonths > 0) {
        statuses.push("同盟 残り" + relation.allianceMonths + "か月");
      }
      if (relation.nonAggressionMonths > 0) {
        statuses.push("不可侵条約 残り" + relation.nonAggressionMonths + "か月");
      }
      document.getElementById("relationship-status").textContent =
        statuses.length ? statuses.join(" / ") : "有効な条約はありません";
    }

    var startButton = document.getElementById("start-game");
    if (mode === "selecting") {
      startButton.hidden = false;
      startButton.disabled = false;
      startButton.textContent = district.name + (
        onlineSetupMode === "create" ? "で部屋を作成" :
          onlineSetupMode === "join" ? "で参加" : "で開始"
      );
    } else {
      startButton.hidden = true;
    }

    updateMapSelection();
    if (isPlaying) {
      renderDomesticActions();
      renderDiplomacyActions();
      renderInvasionActions();
    }
  }

  function hasAvailableAction() {
    var domesticAvailable = window.YOKOHAMA_GAME.getDomesticOptions(gameState).some(function (option) {
      return option.available;
    });
    if (domesticAvailable) {
      return true;
    }
    var diplomacyAvailable = gameState.factions.some(function (faction) {
      return faction.id !== playerDistrictId &&
        window.YOKOHAMA_DIPLOMACY.getActions(gameState, faction.id).some(function (option) {
          return option.available;
        });
    });
    return diplomacyAvailable || districts.some(function (district) {
      return window.YOKOHAMA_GAME.getInvasionOption(gameState, district.id, mapData).available;
    });
  }

  function updateActionPoints() {
    if (!gameState) {
      document.getElementById("action-points-badge").hidden = true;
      return;
    }
    document.getElementById("action-points-badge").hidden = false;
    document.getElementById("action-points-badge").textContent =
      "行動P " + (gameState.actionPoints || 0) + "/" + (gameState.actionPointsMax || 3);
  }

  function renderCpuLog(actions) {
    var panel = document.getElementById("cpu-log-panel");
    var list = document.getElementById("cpu-log-list");
    panel.hidden = false;
    if (!gameState.cpuActionLog) {
      gameState.cpuActionLog = [];
    }
    (actions || []).forEach(function (action) {
      var text;
      if (action.type === "domestic") {
        text = action.actorName + "：" + action.actionName;
      } else if (action.type === "diplomacy") {
        text = action.actorName + "：" + action.targetName + "に" + action.actionName;
      } else {
        text = action.actorName + "が" + action.targetName + "へ侵攻し" +
          (action.victory ? "勝利" : "敗北") +
          (action.intervened ? "（プレイヤー参戦）" : "");
      }
      gameState.cpuActionLog.unshift({
        year: gameState.year,
        month: gameState.month,
        text: text
      });
      addNews(text, action.type === "invasion" || action.type === "diplomacy");
    });
    list.textContent = "";
    gameState.cpuActionLog.slice(0, 30).forEach(function (entry) {
      var item = document.createElement("li");
      item.textContent = entry.year + "年" + entry.month + "月 " + entry.text;
      list.appendChild(item);
    });
    renderNews();
    updateActionHistoryVisibility();
    if (!actions || !actions.length) {
      return;
    }
  }

  function addNews(text, important) {
    if (!gameState.news) gameState.news = [];
    if (!gameState.timeline) gameState.timeline = [];
    var entry = {
      year: gameState.year,
      month: gameState.month,
      text: text
    };
    gameState.news.unshift(entry);
    if (important) gameState.timeline.unshift(entry);
    gameState.news = gameState.news.slice(0, 100);
    gameState.timeline = gameState.timeline.slice(0, 300);
  }

  function renderNews() {
    var newsList = document.getElementById("news-list");
    var timelineList = document.getElementById("timeline-list");
    if (!gameState.news) gameState.news = [];
    if (!gameState.timeline) gameState.timeline = [];
    newsList.textContent = "";
    gameState.news.slice(0, 30).forEach(function (entry) {
      var item = document.createElement("li");
      item.textContent = entry.year + "年" + entry.month + "月 " + entry.text;
      newsList.appendChild(item);
    });
    if (!gameState.news.length) {
      var emptyNews = document.createElement("li");
      emptyNews.textContent = "ニュースはまだありません。";
      newsList.appendChild(emptyNews);
    }
    timelineList.textContent = "";
    gameState.timeline.slice(0, 100).forEach(function (entry) {
      var item = document.createElement("li");
      item.textContent = entry.year + "年" + entry.month + "月 " + entry.text;
      timelineList.appendChild(item);
    });
    if (!gameState.timeline.length) {
      var emptyTimeline = document.createElement("li");
      emptyTimeline.textContent = "年表に記録された出来事はまだありません。";
      timelineList.appendChild(emptyTimeline);
    }
  }

  function renderPlayerLog() {
    var list = document.getElementById("player-log-list");
    if (!gameState.playerActionLog) {
      gameState.playerActionLog = [];
    }
    list.textContent = "";
    gameState.playerActionLog.slice(0, 30).forEach(function (entry) {
      var item = document.createElement("li");
      item.textContent = entry.year + "年" + entry.month + "月 " + entry.text;
      list.appendChild(item);
    });
    updateActionHistoryVisibility();
  }

  function updateActionHistoryVisibility() {
    var hasEntries = gameState &&
      ((gameState.playerActionLog || []).length || (gameState.cpuActionLog || []).length);
    document.getElementById("action-history-section").hidden =
      activeTab !== "domestic" || !hasEntries;
  }

  function addPlayerLog(text) {
    if (!gameState.playerActionLog) {
      gameState.playerActionLog = [];
    }
    gameState.playerActionLog.unshift({
      year: gameState.year,
      month: gameState.month,
      text: text
    });
    addNews("プレイヤー：" + text, false);
    renderNews();
  }

  function renderIntervention(request) {
    var panel = document.getElementById("intervention-panel");
    if (!request) {
      panel.hidden = true;
      document.body.classList.remove("has-intervention");
      return;
    }
    panel.hidden = false;
    document.body.classList.add("has-intervention");
    document.getElementById("intervention-copy").textContent =
      request.actorName + "が同盟国 " + request.targetName +
      "（" + request.territoryName + "）へ侵攻しました。参戦しますか？";
    window.requestAnimationFrame(function () {
      document.getElementById("join-intervention").focus();
    });
  }

  function renderAllianceRequest(request) {
    var panel = document.getElementById("alliance-request-panel");
    if (!request) {
      panel.hidden = true;
      document.body.classList.remove("has-intervention");
      return;
    }
    panel.hidden = false;
    document.body.classList.add("has-intervention");
    document.getElementById("alliance-request-copy").textContent =
      request.applicantName + "から同盟申請があります。\n" +
      "友好度 " + request.friendship + "/100、相手の軍事力 " + request.applicantMilitary +
      "、経済力 " + request.applicantEconomy + "、領土数 " +
      request.applicantTerritories + "。\n" +
      "メリット：侵攻時の防衛支援と友好関係の安定。デメリット：条約期間中は敵対的な外交を一部行えません。";
    window.requestAnimationFrame(function () {
      document.getElementById("accept-alliance").focus();
    });
  }

  function resolveAllianceRequest(accepted) {
    if (!gameState || !gameState.pendingAllianceRequest) {
      return;
    }
    var request = gameState.pendingAllianceRequest;
    var result = window.YOKOHAMA_DIPLOMACY.resolveAllianceRequest(
      gameState,
      accepted
    );
    renderAllianceRequest(null);
    document.body.classList.remove("has-intervention");
    addPlayerLog(
      request.applicantName + "の同盟申請を" +
      (accepted ? "受諾" : "拒否") + "しました"
    );
    renderPlayerLog();
    document.getElementById("turn-message").textContent =
      request.applicantName + "の同盟申請：" +
      (accepted ? "受諾" : "拒否") + "しました。";
    if (gameState.cpuTurnProgress) {
      delete gameState.cpuTurnProgress.pendingAlliance;
      var cpuResult = window.YOKOHAMA_CPU.runTurn(gameState, mapData);
      renderCpuLog(cpuResult.actions);
      if (cpuResult.pendingAlliance) {
        renderAllianceRequest(cpuResult.request);
        return;
      }
      if (cpuResult.pendingIntervention) {
        renderIntervention(cpuResult.request);
        return;
      }
      advanceMonth(
        request.applicantName + "の同盟申請を" +
        (accepted ? "受諾" : "拒否")
      );
    }
  }

  function showGameResult(status) {
    var panel = document.getElementById("game-result-panel");
    if (!panel) {
      return;
    }
    panel.hidden = false;
    document.getElementById("domestic-panel").hidden = true;
    document.getElementById("diplomacy-panel").hidden = true;
    document.getElementById("invasion-panel").hidden = true;
    document.getElementById("action-history-section").hidden = true;
    document.getElementById("intervention-panel").hidden = true;
    document.getElementById("alliance-request-panel").hidden = true;
    document.getElementById("turn-controls").hidden = true;
    document.getElementById("game-tabs").hidden = true;
    document.querySelector(".intro").hidden = true;
    document.querySelector(".map-layout").hidden = true;
    document.getElementById("news-panel").hidden = true;
    document.getElementById("timeline-panel").hidden = true;
    document.getElementById("phase-copy").textContent =
      status === "victory" ? "横浜18区の統一を達成しました。" : "プレイヤー勢力の領土がなくなりました。";
    if (status === "victory") {
      document.getElementById("game-result-kicker").textContent = "VICTORY";
      document.getElementById("game-result-title").textContent = "横浜統一";
      document.getElementById("game-result-copy").textContent =
        "全18区を統合し、横浜市をひとつの勢力にしました。";
    } else {
      document.getElementById("game-result-kicker").textContent = "DEFEAT";
      document.getElementById("game-result-title").textContent = "敗北";
      document.getElementById("game-result-copy").textContent =
        "プレイヤーの領土はなくなりました。新しいゲームで再挑戦できます。";
    }
  }

  function renderDomesticActions() {
    var options = window.YOKOHAMA_GAME.getDomesticOptions(gameState);
    var container = document.getElementById("domestic-actions");
    var actionMessage = document.getElementById("action-message");
    var advanceButton = document.getElementById("advance-month");

    container.textContent = "";
    options.forEach(function (option) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "domestic-action";
      button.disabled = !option.available ||
        (onlineRoom && (!onlineRoom.guestFactionId || hasSubmittedOnlineOrder()));
      button.title = option.reason;
      button.setAttribute("data-domestic-action", option.id);

      var name = document.createElement("span");
      name.className = "domestic-action-name";
      name.textContent = option.name;
      var effect = document.createElement("span");
      effect.className = "domestic-action-effect";
      effect.textContent = option.statName + " +" + option.increase;
      var cost = document.createElement("span");
      cost.className = "domestic-action-cost";
      cost.textContent = "費用 " + option.cost.toLocaleString("ja-JP") + " G";
      var status = document.createElement("span");
      status.className = "domestic-action-status";
      status.textContent = option.available
        ? "消費 " + (option.points || 1) + "Pで実行"
        : option.reason;

      button.appendChild(name);
      button.appendChild(effect);
      button.appendChild(cost);
      button.appendChild(status);
      button.addEventListener("click", function () {
        performDomesticAction(option.id);
      });
      container.appendChild(button);
    });

    var waitButton = document.createElement("button");
    waitButton.type = "button";
    waitButton.className = "domestic-action wait-action";
    var waitName = document.createElement("span");
    waitName.className = "domestic-action-name";
    waitName.textContent = "静観して次の月へ";
    var waitEffect = document.createElement("span");
    waitEffect.className = "domestic-action-effect";
    waitEffect.textContent = "行動せず、月を進める";
    var waitStatus = document.createElement("span");
    waitStatus.className = "domestic-action-status";
    waitStatus.textContent = "費用なし";
    waitButton.appendChild(waitName);
    waitButton.appendChild(waitEffect);
    waitButton.appendChild(waitStatus);
    waitButton.disabled = Boolean(onlineRoom &&
      (!onlineRoom.guestFactionId || hasSubmittedOnlineOrder()));
    waitButton.addEventListener("click", function () {
      if (onlineRoom) {
        submitOnlineOrder({ type: "wait" });
      } else {
        advanceMonth("静観しました", true);
      }
    });
    container.appendChild(waitButton);

    if (onlineRoom && !onlineRoom.guestFactionId) {
      actionMessage.textContent = "友人が部屋に参加するまでお待ちください。";
      advanceButton.disabled = true;
      advanceButton.textContent = "相手の参加待ち";
    } else if (onlineRoom && hasSubmittedOnlineOrder()) {
      actionMessage.textContent = "行動を送信しました。相手の行動を待っています。";
      advanceButton.disabled = true;
      advanceButton.textContent = "相手の行動待ち";
    } else if (onlineRoom) {
      actionMessage.textContent = "今月の行動を1つ選んで送信してください。";
      advanceButton.disabled = false;
      advanceButton.textContent = "静観を送信";
    } else if (gameState.actionPoints <= 0) {
      actionMessage.textContent = "行動ポイントを使い切りました。ターン終了して次の月へ進めます。";
      advanceButton.disabled = false;
      advanceButton.textContent = "ターン終了";
    } else if (!hasAvailableAction()) {
      actionMessage.textContent = "実行できる行動がありません。ターン終了して次の月へ進めます。";
      advanceButton.disabled = false;
      advanceButton.textContent = "ターン終了";
    } else {
      actionMessage.textContent = "残り行動ポイントを使って、内政・外交・侵攻から行動できます。";
      advanceButton.disabled = false;
      advanceButton.textContent = "ターン終了";
    }
  }

  function renderDiplomacyActions() {
    var panel = document.getElementById("diplomacy-panel");
    var container = document.getElementById("diplomacy-actions");
    var message = document.getElementById("diplomacy-message");
    container.textContent = "";

    var target = getOwnerFaction(selectedDistrictId);
    if (!target || target.id === playerDistrictId) {
      message.textContent = "地図から外交相手を選択してください。";
      return;
    }

    message.textContent = target.name + "との外交行動";
    window.YOKOHAMA_DIPLOMACY.getActions(gameState, target.id).forEach(function (option) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "domestic-action diplomacy-action";
      button.disabled = !option.available;
      button.disabled = button.disabled ||
        Boolean(onlineRoom && (!onlineRoom.guestFactionId || hasSubmittedOnlineOrder()));
      button.title = option.reason;
      button.setAttribute("data-diplomacy-action", option.id);

      var name = document.createElement("span");
      name.className = "domestic-action-name";
      name.textContent = option.label;
      var effect = document.createElement("span");
      effect.className = "domestic-action-effect";
      effect.textContent = option.effect;
      var cost = document.createElement("span");
      cost.className = "domestic-action-cost";
      cost.textContent = "費用 " + option.cost.toLocaleString("ja-JP") + " G";
      var status = document.createElement("span");
      status.className = "domestic-action-status";
      status.textContent = option.available
        ? "消費1Pで申請"
        : option.reason;

      button.appendChild(name);
      button.appendChild(effect);
      button.appendChild(cost);
      button.appendChild(status);
      button.addEventListener("click", function () {
        performDiplomaticAction(target.id, option.id);
      });
      container.appendChild(button);
    });
  }

  function renderInvasionActions() {
    var target = getOwnerFaction(selectedDistrictId);
    var territory = districts.find(function (district) {
      return district.id === selectedDistrictId;
    });
    var button = document.getElementById("invasion-action");
    if (!target || !territory || target.id === playerDistrictId) {
      document.getElementById("invasion-message").textContent = target
        ? "自勢力の区です。地図から侵攻先を選択してください。"
        : "地図から侵攻先を選択してください。";
      document.getElementById("invasion-cost").textContent = "";
      document.getElementById("invasion-status").textContent = "";
      button.disabled = true;
      return;
    }

    var option = window.YOKOHAMA_GAME.getInvasionOption(gameState, territory.id, mapData);
    document.getElementById("invasion-message").textContent =
      territory.name + "（" + target.name + "勢力）";
    document.getElementById("invasion-cost").textContent =
      "費用 " + option.cost.toLocaleString("ja-JP") + " G";
    document.getElementById("invasion-status").textContent =
      option.available ? "消費2P・勝利時は対象1区のみ獲得" : option.reason;
    button.disabled = !option.available;
    button.disabled = button.disabled ||
      Boolean(onlineRoom && (!onlineRoom.guestFactionId || hasSubmittedOnlineOrder()));
    button.title = option.reason;
  }

  function performDomesticAction(actionId) {
    if (mode !== "playing" || !gameState) {
      return;
    }
    if (onlineRoom) {
      submitOnlineOrder({ type: "domestic", actionId: actionId });
      return;
    }

    var result = window.YOKOHAMA_GAME.applyDomesticAction(gameState, actionId);
    selectedDistrictId = playerDistrictId;
    addPlayerLog(result.name + "（費用 " + result.cost.toLocaleString("ja-JP") + " G）");
    renderPlayerLog();
    var summary = result.name + "を実施し、" + result.statName + "が" +
      result.oldValue + "から" + result.newValue + "に上昇（費用 " +
      result.cost.toLocaleString("ja-JP") + " G）";
    updateActionPoints();
    document.getElementById("phase-copy").textContent = summary;
    document.getElementById("turn-message").textContent = gameState.actionPoints <= 0
      ? summary + "。行動ポイントを使い切りました。ターン終了できます。"
      : summary + "。行動ポイントが " + gameState.actionPoints + " 残っています。";
    updateDetails(gameState.factions.find(function (item) {
      return item.id === playerDistrictId;
    }));
  }

  function performDiplomaticAction(targetId, actionId) {
    if (mode !== "playing" || !gameState) {
      return;
    }
    if (onlineRoom) {
      submitOnlineOrder({
        type: "diplomacy",
        targetId: targetId,
        actionId: actionId
      });
      return;
    }

    var target = gameState.factions.find(function (faction) {
      return faction.id === targetId;
    });
    var result;
    if (actionId === "alliance") {
      var allianceResult = window.YOKOHAMA_DIPLOMACY.requestAlliance(
        gameState,
        playerDistrictId,
        targetId
      );
      if (allianceResult.status === "pending") {
        renderAllianceRequest(allianceResult.request);
        return;
      }
      if (allianceResult.status === "rejected") {
        addPlayerLog(target.name + "が同盟申請を拒否しました");
        renderPlayerLog();
        updateDetails(target);
        return;
      }
      result = allianceResult.result;
    } else {
      result = window.YOKOHAMA_DIPLOMACY.applyAction(gameState, targetId, actionId);
    }
    addPlayerLog(target.name + "に" + result.name + "（費用 " +
      result.cost.toLocaleString("ja-JP") + " G）");
    renderPlayerLog();
    var summary = target.name + "に対して" + result.name + "を実施（費用 " +
      result.cost.toLocaleString("ja-JP") + " G）";
    updateActionPoints();
    document.getElementById("phase-copy").textContent = summary;
    document.getElementById("turn-message").textContent = gameState.actionPoints <= 0
      ? summary + "。行動ポイントを使い切りました。ターン終了できます。"
      : summary + "。行動ポイントが " + gameState.actionPoints + " 残っています。";
    updateDetails(target);
  }

  function performInvasion() {
    if (mode !== "playing" || !gameState) {
      return;
    }
    if (onlineRoom) {
      submitOnlineOrder({
        type: "invasion",
        territoryId: selectedDistrictId
      });
      return;
    }

    var territory = districts.find(function (district) {
      return district.id === selectedDistrictId;
    });
    var result = window.YOKOHAMA_GAME.applyInvasion(gameState, territory.id, mapData);
    var outcome = result.victory ? "勝利" : "敗北";
    var invasionSummary = "戦闘結果：" + outcome + "。攻撃戦力 " +
      result.attackerPower.toFixed(1) + "、防御戦力 " +
      result.defenderPower.toFixed(1) + "。";
    invasionSummary += result.victory
      ? territory.name + "を獲得しました。残りの領土は維持されます。残存勢力 " + result.factionCount + "。"
      : result.defenderName + "への侵攻に失敗しました。";
    invasionSummary += "費用 " + result.cost.toLocaleString("ja-JP") + " G";
    addPlayerLog(invasionSummary);
    renderPlayerLog();
    updateActionPoints();
    document.getElementById("phase-copy").textContent = invasionSummary;
    document.getElementById("turn-message").textContent = gameState.actionPoints <= 0
      ? invasionSummary + "。行動ポイントを使い切りました。ターン終了できます。"
      : invasionSummary + "。行動ポイントが " + gameState.actionPoints + " 残っています。";
    updateDetails(territory);
  }

  function selectDistrict(id) {
    var district = districts.find(function (item) {
      return item.id === id;
    });
    if (!district || mode === "title") {
      return;
    }

    selectedDistrictId = id;
    updateDetails(district);
  }

  function beginSelection() {
    mode = "selecting";
    titleScreen.hidden = true;
    gameScreen.hidden = false;
    document.getElementById("map-heading").textContent = "プレイヤー勢力を選択";
    document.getElementById("phase-copy").textContent = "地図から1区を選び、初期ステータスを確認してください。";
    document.getElementById("phase-badge-text").textContent = "勢力選択";
    document.getElementById("phase-badge").setAttribute("aria-label", "プレイヤー勢力選択");
    document.getElementById("faction-status-text").textContent = "未選択";
    document.getElementById("detail-hint").textContent = "勢力図から区を選ぶと、初期ステータスが表示されます。";
    document.getElementById("district-stats").hidden = true;
    document.getElementById("relationship-panel").hidden = true;
    document.getElementById("invasion-panel").hidden = true;
    document.getElementById("detail-name").textContent = "区を選択";
    document.getElementById("detail-footer-text").textContent = "初期状態では全18区が独立";
    document.getElementById("start-game").hidden = false;
    document.getElementById("start-game").disabled = true;
    document.getElementById("start-game").textContent = "区を選択してください";
    document.getElementById("domestic-panel").hidden = true;
    document.getElementById("diplomacy-panel").hidden = true;
    document.getElementById("turn-controls").hidden = true;
    updateMapSelection();
  }

  function startGame() {
    if (mode !== "selecting" || !selectedDistrictId) {
      return;
    }

    if (onlineSetupMode) {
      startOnlineGame(selectedDistrictId);
      return;
    }

    playerDistrictId = selectedDistrictId;
    var scenario = document.getElementById("scenario-select").value;
    var difficulty = document.getElementById("difficulty-select").value;
    var cpuStrength = document.getElementById("cpu-strength-select").value;
    gameState = window.YOKOHAMA_GAME.createState(districts, playerDistrictId, {
      scenario: scenario,
      difficulty: difficulty,
      cpuStrength: cpuStrength
    });
    mode = "playing";
    finishStartingGame();
  }

  function finishStartingGame() {
    var playerDistrict = gameState.factions.find(function (item) {
      return item.id === playerDistrictId;
    });
    document.getElementById("month-badge").hidden = false;
    document.getElementById("game-date").textContent = gameState.year + "年" + gameState.month + "月";
    document.getElementById("map-heading").textContent = "ゲーム開始";
    document.getElementById("phase-copy").textContent =
      playerDistrict.name + "を率いてスタート。今月の行動を1つ選んでください。";
    document.getElementById("phase-badge-text").textContent = "プレイヤー: " + playerDistrict.shortName;
    document.getElementById("phase-badge").setAttribute("aria-label", "プレイヤー勢力 " + playerDistrict.name);
    document.getElementById("player-legend").hidden = false;
    document.getElementById("domestic-heading").textContent = playerDistrict.name + "の今月の行動";
    document.getElementById("district-count-label").textContent = "残存勢力";
    updateActionPoints();
    document.getElementById("game-tabs").hidden = false;
    document.getElementById("detail-footer-text").textContent = "あなたが率いるプレイヤー勢力";
    document.getElementById("start-game").hidden = true;
    document.getElementById("domestic-panel").hidden = false;
    document.getElementById("diplomacy-panel").hidden = false;
    document.getElementById("turn-controls").hidden = false;
    document.getElementById("turn-message").textContent = onlineRoom
      ? "毎月1つ行動を選び、両者が送信すると月が進みます。"
      : "行動ポイントは各月3です。ポイントを使い切るか、ターン終了できます。";
    document.getElementById("action-history-section").hidden = true;
    updateDetails(playerDistrict);
    renderNews();
    setActiveTab("domestic");
    renderOnlineStatus();
    saveGame(false);
  }

  function startOnlineGame(factionId) {
    var startButton = document.getElementById("start-game");
    startButton.disabled = true;
    startButton.textContent = "オンライン接続中…";
    document.getElementById("online-entry-message").textContent =
      "オンライン部屋に接続しています。";

    if (onlineSetupMode === "create") {
      playerDistrictId = factionId;
      gameState = window.YOKOHAMA_GAME.createState(districts, factionId, {
        scenario: "independent",
        difficulty: document.getElementById("difficulty-select").value,
        cpuStrength: document.getElementById("cpu-strength-select").value
      });
      gameState.humanFactionIds = [factionId];
      gameState.playerActionUsedByFaction = {};
      gameState.actionPointsByFaction = {};
      gameState.actionPointsByFaction[factionId] = gameState.actionPointsMax;

      window.YOKOHAMA_ONLINE.createRoom(onlineRoomCode, factionId, gameState)
        .then(function () {
          return window.YOKOHAMA_ONLINE.getUserId();
        })
        .then(function (userId) {
          onlineRoom = {
            code: onlineRoomCode,
            role: "host",
            factionId: factionId,
            userId: userId,
            turn: gameState.turn,
            orders: {}
          };
          onlineSetupMode = null;
          mode = "playing";
          finishStartingGame();
          startOnlinePolling();
        })
        .catch(function (error) {
          startButton.disabled = false;
          startButton.textContent = "選択した区で開始";
          showOnlineEntryMessage(error.message);
        });
      return;
    }

    window.YOKOHAMA_ONLINE.joinRoom(onlineRoomCode, factionId)
      .then(function (room) {
        return window.YOKOHAMA_ONLINE.getUserId().then(function (userId) {
          return { room: room, userId: userId };
        });
      })
      .then(function (result) {
        gameState = result.room.game_state;
        gameState.humanFactionIds = [result.room.host_faction, result.room.guest_faction];
        gameState.playerActionUsedByFaction = gameState.playerActionUsedByFaction || {};
        gameState.actionPointsByFaction = gameState.actionPointsByFaction || {};
        gameState.actionPointsByFaction[result.room.guest_faction] =
          gameState.actionPointsMax || 3;
        playerDistrictId = factionId;
        gameState.playerDistrictId = factionId;
        gameState.actionPoints = gameState.actionPointsByFaction[factionId] ||
          gameState.actionPointsMax || 3;
        gameState.playerActionUsed = Boolean(gameState.playerActionUsedByFaction[factionId]);
        selectedDistrictId = factionId;
        onlineRoom = {
          code: result.room.room_code,
          role: "guest",
          factionId: factionId,
          hostFactionId: result.room.host_faction,
          guestFactionId: factionId,
          userId: result.userId,
          turn: gameState.turn,
          orders: result.room.orders || {}
        };
        onlineSetupMode = null;
        mode = "playing";
        finishStartingGame();
        startOnlinePolling();
      })
      .catch(function (error) {
        startButton.disabled = false;
        startButton.textContent = "選択した区で開始";
        showOnlineEntryMessage(error.message);
      });
  }

  function showOnlineEntryMessage(message) {
    document.getElementById("online-entry-message").textContent = message;
    if (mode === "selecting") {
      document.getElementById("phase-copy").textContent = message;
    }
  }

  function isOnlineConfigured() {
    var config = window.YOKOHAMA_SUPABASE_CONFIG;
    return Boolean(config && config.url && config.anonKey);
  }

  function restoreOnlineRoom(savedRoom) {
    window.YOKOHAMA_ONLINE.getUserId().then(function (userId) {
      return window.YOKOHAMA_ONLINE.getRoom(savedRoom.code).then(function (room) {
        if (room.host_id !== userId && room.guest_id !== userId) {
          throw new Error("このブラウザーはオンライン対戦の参加者ではありません。");
        }
        playerDistrictId = room.host_id === userId
          ? room.host_faction
          : room.guest_faction;
        gameState = room.game_state;
        gameState.humanFactionIds = [room.host_faction, room.guest_faction].filter(Boolean);
        gameState.playerActionUsedByFaction = gameState.playerActionUsedByFaction || {};
        gameState.actionPointsByFaction = gameState.actionPointsByFaction || {};
        gameState.actionPointsByFaction[playerDistrictId] =
          gameState.actionPointsByFaction[playerDistrictId] || gameState.actionPointsMax || 3;
        gameState.playerDistrictId = playerDistrictId;
        gameState.actionPoints = gameState.actionPointsByFaction[playerDistrictId];
        gameState.playerActionUsed = Boolean(gameState.playerActionUsedByFaction[playerDistrictId]);
        onlineRoom = {
          code: room.room_code,
          role: room.host_id === userId ? "host" : "guest",
          factionId: playerDistrictId,
          hostFactionId: room.host_faction,
          guestFactionId: room.guest_faction,
          userId: userId,
          turn: gameState.turn,
          orders: room.orders || {}
        };
        selectedDistrictId = gameState.territoryOwners[selectedDistrictId]
          ? selectedDistrictId
          : playerDistrictId;
        document.getElementById("game-date").textContent =
          gameState.year + "年" + gameState.month + "月";
        updateActionPoints();
        updateDetails(districts.find(function (district) {
          return district.id === selectedDistrictId;
        }));
        renderOnlineStatus();
        saveGame(false);
        startOnlinePolling();
      });
    }).catch(function (error) {
      document.getElementById("turn-message").textContent =
        "オンライン対戦に再接続できませんでした: " + error.message;
    });
  }

  function createRoomCode() {
    var alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var bytes = new Uint8Array(6);
    window.crypto.getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (byte) {
      return alphabet[byte % alphabet.length];
    }).join("");
  }

  function beginOnlineSelection(setupMode, roomCode) {
    onlineSetupMode = setupMode;
    onlineRoomCode = roomCode || createRoomCode();
    beginSelection();
    document.getElementById("map-heading").textContent = setupMode === "create"
      ? "オンライン対戦の勢力を選択"
      : "オンライン対戦に参加する勢力を選択";
    document.getElementById("phase-copy").textContent = setupMode === "create"
      ? "率いる区を選び、部屋を作成してください。部屋コードを友人に共有します。"
      : "率いる区を選んで参加してください。相手と同じ区は選べません。";
    document.getElementById("start-game").textContent =
      "地図から勢力を選択してください";
    document.getElementById("start-game").disabled = true;
  }

  function showOnlineMatchMessage(message) {
    var panel = document.getElementById("online-match-status");
    panel.hidden = !onlineRoom;
    if (!onlineRoom) {
      return;
    }
    document.getElementById("online-room-label").textContent =
      "オンライン対戦 • 部屋コード " + onlineRoom.code;
    document.getElementById("online-match-message").textContent = message;
  }

  function renderOnlineStatus() {
    if (!onlineRoom) {
      document.getElementById("online-match-status").hidden = true;
      return;
    }
    if (!onlineRoom.guestFactionId) {
      showOnlineMatchMessage("友人に部屋コードを共有してください。参加するまで行動できません。ホスト側の画面を開いたままにしてください。");
      return;
    }
    var submitted = onlineRoom.orders || {};
    var ownOrder = Boolean(submitted[onlineRoom.factionId]);
    var otherFactionId = onlineRoom.role === "host"
      ? onlineRoom.guestFactionId
      : onlineRoom.hostFactionId;
    var otherOrder = Boolean(submitted[otherFactionId]);
    showOnlineMatchMessage(ownOrder
      ? (otherOrder ? "両者の行動を確認しました。ホストが月を進めています。" : "行動を送信しました。相手の行動を待っています。")
      : "今月の行動を1つ選んでください。相手の行動後、CPU勢力と月次処理が自動で進みます。");
  }

  function hasSubmittedOnlineOrder() {
    return Boolean(onlineSubmitting || (onlineRoom && onlineRoom.orders &&
      onlineRoom.orders[onlineRoom.factionId]));
  }

  function startOnlinePolling() {
    if (onlinePollTimer) {
      window.clearInterval(onlinePollTimer);
    }
    pollOnlineRoom();
    onlinePollTimer = window.setInterval(pollOnlineRoom, 1800);
  }

  function pollOnlineRoom() {
    if (!onlineRoom || onlineResolving || mode !== "playing") {
      return;
    }
    window.YOKOHAMA_ONLINE.getRoom(onlineRoom.code).then(function (room) {
      if (!onlineRoom || mode !== "playing") {
        return;
      }
      if (room.status === "waiting") {
        renderOnlineStatus();
        return;
      }
      var isHost = room.host_id === onlineRoom.userId;
      onlineRoom.role = isHost ? "host" : "guest";
      onlineRoom.hostFactionId = room.host_faction;
      onlineRoom.guestFactionId = room.guest_faction;
      onlineRoom.orders = room.orders || {};
      gameState.humanFactionIds = [room.host_faction, room.guest_faction];
      gameState.playerActionUsedByFaction = gameState.playerActionUsedByFaction || {};
      gameState.actionPointsByFaction = gameState.actionPointsByFaction || {};
      gameState.actionPointsByFaction[room.host_faction] =
        gameState.actionPointsByFaction[room.host_faction] || gameState.actionPointsMax || 3;
      gameState.actionPointsByFaction[room.guest_faction] =
        gameState.actionPointsByFaction[room.guest_faction] || gameState.actionPointsMax || 3;

      if (room.game_state.turn !== onlineRoom.turn) {
        gameState = room.game_state;
        gameState.humanFactionIds = [room.host_faction, room.guest_faction];
        gameState.playerActionUsedByFaction = gameState.playerActionUsedByFaction || {};
        gameState.actionPointsByFaction = gameState.actionPointsByFaction || {};
        playerDistrictId = onlineRoom.factionId;
        gameState.playerDistrictId = playerDistrictId;
        gameState.actionPoints = gameState.actionPointsByFaction[playerDistrictId] ||
          gameState.actionPointsMax || 3;
        gameState.playerActionUsed = Boolean(gameState.playerActionUsedByFaction[playerDistrictId]);
        onlineRoom.turn = room.game_state.turn;
        onlineRoom.orders = {};
        selectedDistrictId = selectedDistrictId &&
          gameState.territoryOwners[selectedDistrictId]
          ? selectedDistrictId
          : playerDistrictId;
        document.getElementById("game-date").textContent =
          gameState.year + "年" + gameState.month + "月";
        updateActionPoints();
        renderPlayerLog();
        renderCpuLog([]);
        renderNews();
        updateDetails(districts.find(function (district) {
          return district.id === selectedDistrictId;
        }));
        document.getElementById("turn-message").textContent =
          "相手とCPUの行動が反映されました。";
      }

      renderOnlineStatus();
      if (room.status === "finished") {
        showOnlineGameResult();
        return;
      }
      renderDomesticActions();
      renderDiplomacyActions();
      renderInvasionActions();
      if (isHost && room.orders[room.host_faction] && room.orders[room.guest_faction]) {
        resolveOnlineTurn(room);
      }
    }).catch(function (error) {
      showOnlineMatchMessage("部屋の同期に失敗しました: " + error.message);
    });
  }

  function resolveOnlineTurn(room) {
    if (onlineResolving || room.game_state.turn !== onlineRoom.turn) {
      return;
    }
    onlineResolving = true;
    var resolvedState = JSON.parse(JSON.stringify(gameState));
    resolvedState.humanFactionIds = [room.host_faction, room.guest_faction];
    resolvedState.playerActionUsedByFaction = resolvedState.playerActionUsedByFaction || {};
    resolvedState.actionPointsByFaction = resolvedState.actionPointsByFaction || {};

    try {
      var factionOrder = resolvedState.turn % 2 === 1
        ? [room.host_faction, room.guest_faction]
        : [room.guest_faction, room.host_faction];
      factionOrder.forEach(function (factionId) {
        var order = room.orders[factionId];
        var actor = resolvedState.factions.find(function (faction) {
          return faction.id === factionId;
        });
        if (!order) {
          throw new Error("対戦相手の勢力または行動を確認できません。");
        }
        if (!actor || resolvedState.gameOver) {
          var endedName = actor ? actor.name : factionId;
          resolvedState.playerActionLog.unshift({
            year: resolvedState.year,
            month: resolvedState.month,
            text: endedName + "：勢力が統合され行動できず"
          });
          return;
        }
        resolvedState.playerDistrictId = factionId;
        resolvedState.actionPoints = resolvedState.actionPointsByFaction[factionId] || 3;
        resolvedState.playerActionUsed = Boolean(resolvedState.playerActionUsedByFaction[factionId]);
        var summary;
        if (order.type === "domestic") {
          var domesticOption = window.YOKOHAMA_GAME.getDomesticOptions(
            resolvedState,
            factionId
          ).find(function (option) {
            return option.id === order.actionId;
          });
          if (!domesticOption || !domesticOption.available) {
            summary = "行動失敗：" + (domesticOption ? domesticOption.reason : "行動が見つかりません");
          } else {
            var domestic = window.YOKOHAMA_GAME.applyDomesticAction(
              resolvedState,
              order.actionId,
              factionId
            );
            summary = domestic.name;
          }
        } else if (order.type === "diplomacy") {
          var diplomacyOption = window.YOKOHAMA_DIPLOMACY.getActions(
            resolvedState,
            order.targetId,
            factionId
          ).find(function (option) {
            return option.id === order.actionId;
          });
          if (!diplomacyOption || !diplomacyOption.available) {
            summary = "外交失敗：" + (diplomacyOption ? diplomacyOption.reason : "行動が見つかりません");
          } else {
            var diplomacy = window.YOKOHAMA_DIPLOMACY.applyAction(
              resolvedState,
              order.targetId,
              order.actionId,
              factionId
            );
            summary = diplomacy.name;
          }
        } else if (order.type === "invasion") {
          var invasionOption = window.YOKOHAMA_GAME.getInvasionOption(
            resolvedState,
            order.territoryId,
            mapData,
            factionId
          );
          if (!invasionOption.available) {
            summary = "侵攻失敗：" + invasionOption.reason;
          } else {
            var invasion = window.YOKOHAMA_GAME.applyInvasion(
              resolvedState,
              order.territoryId,
              mapData,
              factionId
            );
            summary = invasion.victory ? "侵攻に勝利" : "侵攻に敗北";
          }
        } else if (order.type === "wait") {
          summary = "静観";
        } else {
          throw new Error("対戦相手から不明な行動が届きました。");
        }
        resolvedState.playerActionLog.unshift({
          year: resolvedState.year,
          month: resolvedState.month,
          text: actor.name + "：" + summary
        });
        resolvedState.news.unshift({
          year: resolvedState.year,
          month: resolvedState.month,
          text: actor.name + "：" + summary
        });
      });

      resolvedState.playerDistrictId = room.host_faction;
      var cpuResult = window.YOKOHAMA_CPU.runTurn(resolvedState, mapData);
      while (cpuResult.pendingIntervention) {
        var allyId = resolvedState.humanFactionIds.find(function (factionId) {
          var relation = window.YOKOHAMA_DIPLOMACY.getRelation(
            resolvedState,
            factionId,
            cpuResult.request.targetFactionId
          );
          return relation && relation.allianceMonths > 0;
        });
        cpuResult = window.YOKOHAMA_CPU.resolveIntervention(
          resolvedState,
          mapData,
          false,
          Math.random,
          allyId || room.host_faction
        );
      }
      var cpuLogEntries = cpuResult.actions.map(function (action) {
          return {
            year: resolvedState.year,
            month: resolvedState.month,
            text: action.actorName + "：" +
              (action.actionName || (action.victory ? "侵攻に勝利" : "侵攻に敗北"))
          };
        }).reverse();
      resolvedState.cpuActionLog = cpuLogEntries.concat(
        resolvedState.cpuActionLog || []
      ).slice(0, 100);
      var hostSurvives = resolvedState.factions.some(function (faction) {
        return faction.id === room.host_faction;
      });
      var guestSurvives = resolvedState.factions.some(function (faction) {
        return faction.id === room.guest_faction;
      });
      resolvedState.gameOver = !hostSurvives || !guestSurvives ||
        resolvedState.factions.length === 1;
      if (resolvedState.gameOver) {
        resolvedState.gameStatus = hostSurvives ? "victory" : "defeat";
      } else {
        resolvedState.gameStatus = "playing";
      }
      window.YOKOHAMA_GAME.advanceMonth(resolvedState, true);
      window.YOKOHAMA_DIPLOMACY.advanceMonth(resolvedState);
      resolvedState.playerDistrictId = room.host_faction;
      window.YOKOHAMA_ONLINE.publishTurn(
        onlineRoom.code,
        onlineRoom.turn,
        resolvedState
      ).then(function () {
        onlineResolving = false;
        pollOnlineRoom();
      }).catch(function (error) {
        onlineResolving = false;
        showOnlineMatchMessage("月の確定に失敗しました: " + error.message);
      });
    } catch (error) {
      onlineResolving = false;
      showOnlineMatchMessage("行動の解決に失敗しました: " + error.message);
    }
  }

  function submitOnlineOrder(order) {
    if (!onlineRoom || !onlineRoom.guestFactionId || hasSubmittedOnlineOrder()) {
      return;
    }
    onlineSubmitting = true;
    renderDomesticActions();
    renderDiplomacyActions();
    renderInvasionActions();
    window.YOKOHAMA_ONLINE.submitOrder(
      onlineRoom.code,
      onlineRoom.factionId,
      onlineRoom.turn,
      order
    ).then(function (room) {
      onlineSubmitting = false;
      onlineRoom.orders = room.orders || {};
      renderOnlineStatus();
      renderDomesticActions();
      renderDiplomacyActions();
      renderInvasionActions();
    }).catch(function (error) {
      onlineSubmitting = false;
      renderDomesticActions();
      renderDiplomacyActions();
      renderInvasionActions();
      showOnlineMatchMessage("行動を送信できませんでした: " + error.message);
    });
  }

  function showOnlineGameResult() {
    var playerSurvives = gameState.factions.some(function (faction) {
      return faction.id === playerDistrictId;
    });
    showGameResult(playerSurvives ? "victory" : "defeat");
    document.getElementById("game-result-title").textContent =
      playerSurvives ? "オンライン対戦に勝利" : "オンライン対戦に敗北";
    document.getElementById("game-result-copy").textContent = playerSurvives
      ? "対戦相手の勢力を統合しました。"
      : "あなたの勢力は統合されました。";
  }

  function advanceMonth(actionSummary, allowNoAction) {
    if (mode !== "playing" || !gameState) {
      return;
    }

    if (!gameState.cpuTurnProgress) {
      var cpuResult = window.YOKOHAMA_CPU.runTurn(gameState, mapData);
      renderCpuLog(cpuResult.actions);
      if (cpuResult.pendingAlliance) {
        renderAllianceRequest(cpuResult.request);
        saveGame(false);
        document.getElementById("turn-message").textContent =
          "CPUから同盟申請が届いています。受諾または拒否を選択してください。";
        return;
      }
      if (cpuResult.pendingIntervention) {
        renderIntervention(cpuResult.request);
        saveGame(false);
        document.getElementById("phase-copy").textContent =
          (actionSummary ? actionSummary + "。 " : "") + "CPUの行動を処理中です。";
        document.getElementById("turn-message").textContent =
          "同盟国が攻撃されたため、参戦するか選択してください。";
        return;
      }
      if (cpuResult.gameOver) {
        showGameResult(gameState.gameStatus === "victory" ? "victory" : "defeat");
        return;
      }
    } else if (gameState.cpuTurnProgress.pending) {
      renderIntervention(gameState.cpuTurnProgress.pending);
      return;
    }

    var result = window.YOKOHAMA_GAME.advanceMonth(
      gameState,
      Boolean(allowNoAction) || !hasAvailableAction()
    );
    var expiredTreaties = window.YOKOHAMA_DIPLOMACY.advanceMonth(gameState);
    var settledLabel = result.settledYear + "年" + result.settledMonth + "月";
    var nextLabel = result.nextYear + "年" + result.nextMonth + "月";
    document.getElementById("game-date").textContent = nextLabel;
    updateActionPoints();
    document.getElementById("phase-copy").textContent =
      (actionSummary ? actionSummary + "。 " : "") +
      settledLabel + "の月間収入を計算しました。";
    var message = (actionSummary ? actionSummary + "。 " : "") +
      settledLabel + "の収入処理が完了しました。全勢力 +" +
      result.totalIncome.toLocaleString("ja-JP") + " G、プレイヤー勢力 +" +
      result.playerIncome.toLocaleString("ja-JP") + " G。翌月 " + nextLabel + "へ進みました。";
    if (expiredTreaties.length) {
      var expiryLabels = expiredTreaties.map(function (treaty) {
        var first = gameState.factions.find(function (faction) {
          return faction.id === treaty.firstId;
        });
        var second = gameState.factions.find(function (faction) {
          return faction.id === treaty.secondId;
        });
        var treatyName = treaty.type === "alliance" ? "同盟" : "不可侵条約";
        return first.shortName + "・" + second.shortName + "間の" + treatyName;
      });
      message += " " + expiryLabels.join("、") + "が期限切れになりました。";
    }
    document.getElementById("turn-message").textContent = message;
    saveGame(false);
    if (gameState.gameStatus === "victory" || gameState.gameStatus === "defeat") {
      showGameResult(gameState.gameStatus);
    }

    var currentDistrict = districts.find(function (item) {
      return item.id === selectedDistrictId;
    });
    updateDetails(currentDistrict);
  }

  function resolveCpuIntervention(shouldJoin) {
    if (!gameState || !gameState.cpuTurnProgress) {
      return;
    }
    var cpuResult = window.YOKOHAMA_CPU.resolveIntervention(
      gameState,
      mapData,
      shouldJoin
    );
    renderCpuLog(cpuResult.actions);
    renderIntervention(null);

    if (cpuResult.pendingIntervention) {
      renderIntervention(cpuResult.request);
      return;
    }
    if (cpuResult.gameOver) {
      showGameResult(gameState.gameStatus === "victory" ? "victory" : "defeat");
      return;
    }

    var result = window.YOKOHAMA_GAME.advanceMonth(gameState, true);
    var expiredTreaties = window.YOKOHAMA_DIPLOMACY.advanceMonth(gameState);
    var nextLabel = result.nextYear + "年" + result.nextMonth + "月";
    document.getElementById("game-date").textContent = nextLabel;
    updateActionPoints();
    document.getElementById("phase-copy").textContent =
      "CPUの行動と参戦処理が完了しました。" +
      result.settledYear + "年" + result.settledMonth + "月の収入を計算しました。";
    var message =
      "参戦選択：" + (shouldJoin ? "参戦する" : "参戦しない") + "。 " +
      "全勢力 +" + result.totalIncome.toLocaleString("ja-JP") +
      " G、プレイヤー勢力 +" + result.playerIncome.toLocaleString("ja-JP") +
      " G。翌月 " + nextLabel + "へ進みました。";
    if (expiredTreaties.length) {
      message += " 条約の期間を更新しました。";
    }
    document.getElementById("turn-message").textContent = message;
    var currentDistrict = districts.find(function (item) {
      return item.id === selectedDistrictId;
    });
    updateDetails(currentDistrict);
  }

  function setActiveTab(tabId) {
    activeTab = tabId;
    gameScreen.setAttribute("data-active-tab", activeTab);
    document.querySelectorAll(".game-tab").forEach(function (tab) {
      var isActive = tab.getAttribute("data-tab") === activeTab;
      tab.classList.toggle("is-active", isActive);
      tab.setAttribute("aria-pressed", String(isActive));
    });

    document.querySelector(".intro").hidden = tabId !== "map";
    document.querySelector(".map-layout").hidden =
      ["map", "diplomacy", "military", "statistics"].indexOf(tabId) === -1;
    document.getElementById("domestic-panel").hidden = tabId !== "domestic";
    document.getElementById("diplomacy-panel").hidden = tabId !== "diplomacy";
    document.getElementById("invasion-panel").hidden = tabId !== "military";
    document.getElementById("news-panel").hidden = tabId !== "news";
    document.getElementById("timeline-panel").hidden = tabId !== "timeline";
    updateActionHistoryVisibility();
  }

  document.getElementById("begin-selection").addEventListener("click", beginSelection);
  document.getElementById("start-game").addEventListener("click", startGame);
  document.getElementById("create-online-room").addEventListener("click", function () {
    if (!isOnlineConfigured()) {
      showOnlineEntryMessage("オンライン対戦を使うには、supabase/README.mdに沿ってSupabaseと設定ファイルを準備してください。");
      return;
    }
    beginOnlineSelection("create");
  });
  document.getElementById("join-online-room").addEventListener("click", function () {
    if (!isOnlineConfigured()) {
      showOnlineEntryMessage("オンライン対戦を使うには、supabase/README.mdに沿ってSupabaseと設定ファイルを準備してください。");
      return;
    }
    var code = document.getElementById("online-room-code").value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      showOnlineEntryMessage("部屋コードは英数字6文字で入力してください。");
      return;
    }
    beginOnlineSelection("join", code);
  });
  document.getElementById("load-game").addEventListener("click", loadGame);
  document.getElementById("manual-save").addEventListener("click", function () {
    saveGame(true);
  });
  document.getElementById("advance-month").addEventListener("click", function () {
    if (onlineRoom) {
      submitOnlineOrder({ type: "wait" });
    } else {
      advanceMonth("ターン終了", true);
    }
  });
  document.getElementById("invasion-action").addEventListener("click", performInvasion);
  document.getElementById("join-intervention").addEventListener("click", function () {
    resolveCpuIntervention(true);
  });
  document.getElementById("decline-intervention").addEventListener("click", function () {
    resolveCpuIntervention(false);
  });
  document.getElementById("accept-alliance").addEventListener("click", function () {
    resolveAllianceRequest(true);
  });
  document.getElementById("reject-alliance").addEventListener("click", function () {
    resolveAllianceRequest(false);
  });
  document.querySelectorAll(".game-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      setActiveTab(tab.getAttribute("data-tab"));
    });
  });
  document.getElementById("return-title").addEventListener("click", function () {
    if (onlinePollTimer) {
      window.clearInterval(onlinePollTimer);
      onlinePollTimer = null;
    }
    mode = "title";
    gameState = null;
    onlineRoom = null;
    onlineSetupMode = null;
    playerDistrictId = null;
    selectedDistrictId = null;
    titleScreen.hidden = false;
    gameScreen.hidden = true;
    document.getElementById("game-result-panel").hidden = true;
  });
  document.getElementById("toggle-description").addEventListener("click", function (event) {
    var description = document.getElementById("game-description");
    var expanded = description.hidden;
    description.hidden = !expanded;
    event.currentTarget.setAttribute("aria-expanded", String(expanded));
  });

  layer.addEventListener("click", function (event) {
    var group = event.target.closest(".district");
    if (group && layer.contains(group)) {
      selectDistrict(group.getAttribute("data-district-id"));
    }
  });

  map.addEventListener("keydown", function (event) {
    var group = event.target.closest(".district");
    if (group && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      selectDistrict(group.getAttribute("data-district-id"));
    }
  });

  if (window.localStorage.getItem(SAVE_KEY) || window.localStorage.getItem(LEGACY_SAVE_KEY)) {
    document.getElementById("load-game").disabled = false;
  }

  renderMap();
}());

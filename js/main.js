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
        saveData.state.actionPoints = saveData.state.actionPoints || 2;
        saveData.state.actionPointsMax = saveData.state.actionPointsMax || 2;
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
      playerDistrictId = saveData.playerDistrictId;
      selectedDistrictId = saveData.selectedDistrictId &&
        districts.some(function (district) {
          return district.id === saveData.selectedDistrictId;
        })
        ? saveData.selectedDistrictId
        : playerDistrictId;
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
      updateDetails(districts.find(function (district) {
        return district.id === selectedDistrictId;
      }));
      saveGame(false);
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
      startButton.textContent = district.name + "で開始";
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
      "行動P " + (gameState.actionPoints || 0) + "/" + (gameState.actionPointsMax || 2);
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
      button.disabled = !option.available;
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
      status.textContent = option.available ? "今月の行動に使用" : option.reason;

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
    waitButton.addEventListener("click", function () {
      advanceMonth("静観しました", true);
    });
    container.appendChild(waitButton);

    if (gameState.playerActionUsed) {
      actionMessage.textContent = "今月の行動は完了しました。次の月へ進めます。";
      advanceButton.disabled = false;
      advanceButton.textContent = "次の月へ";
    } else if (!hasAvailableAction()) {
      actionMessage.textContent = "実行できる内政・外交・侵攻がありません。行動せず次の月へ進めます。";
      advanceButton.disabled = false;
      advanceButton.textContent = "次の月へ";
    } else {
      actionMessage.textContent = "内政・外交・侵攻から1つ選ぶと、今月の行動が完了します。";
      advanceButton.disabled = true;
      advanceButton.textContent = "行動を選択してください";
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
      status.textContent = option.available ? "今月の行動に使用" : option.reason;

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
      option.available ? "今月の行動に使用" : option.reason;
    button.disabled = !option.available;
    button.title = option.reason;
  }

  function performDomesticAction(actionId) {
    if (mode !== "playing" || !gameState) {
      return;
    }

    var result = window.YOKOHAMA_GAME.applyDomesticAction(gameState, actionId);
    selectedDistrictId = playerDistrictId;
    addPlayerLog(result.name + "（費用 " + result.cost.toLocaleString("ja-JP") + " G）");
    renderPlayerLog();
    var summary = result.name + "を実施し、" + result.statName + "が" +
      result.oldValue + "から" + result.newValue + "に上昇（費用 " +
      result.cost.toLocaleString("ja-JP") + " G）";
    if (gameState.actionPoints <= 0) {
      advanceMonth(summary);
    } else {
      updateActionPoints();
      document.getElementById("phase-copy").textContent = summary;
      document.getElementById("turn-message").textContent =
        summary + "。行動ポイントが残っています。";
      updateDetails(gameState.factions.find(function (item) {
        return item.id === playerDistrictId;
      }));
    }
  }

  function performDiplomaticAction(targetId, actionId) {
    if (mode !== "playing" || !gameState) {
      return;
    }

    var result = window.YOKOHAMA_DIPLOMACY.applyAction(gameState, targetId, actionId);
    var target = gameState.factions.find(function (faction) {
      return faction.id === targetId;
    });
    addPlayerLog(target.name + "に" + result.name + "（費用 " +
      result.cost.toLocaleString("ja-JP") + " G）");
    renderPlayerLog();
    var summary = target.name + "に対して" + result.name + "を実施（費用 " +
      result.cost.toLocaleString("ja-JP") + " G）";
    if (gameState.actionPoints <= 0) {
      advanceMonth(summary);
    } else {
      updateActionPoints();
      document.getElementById("phase-copy").textContent = summary;
      document.getElementById("turn-message").textContent =
        summary + "。行動ポイントが残っています。";
      updateDetails(target);
    }
  }

  function performInvasion() {
    if (mode !== "playing" || !gameState) {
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
      ? result.defenderName + "を統合しました。残存勢力 " + result.factionCount + "。"
      : result.defenderName + "への侵攻に失敗しました。";
    invasionSummary += "費用 " + result.cost.toLocaleString("ja-JP") + " G";
    addPlayerLog(invasionSummary);
    renderPlayerLog();
    if (gameState.actionPoints <= 0) {
      advanceMonth(invasionSummary);
    } else {
      updateActionPoints();
      document.getElementById("phase-copy").textContent = invasionSummary;
      document.getElementById("turn-message").textContent =
        invasionSummary + "。行動ポイントが残っています。";
      updateDetails(territory);
    }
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
    document.getElementById("turn-message").textContent =
      "行動ポイントは各月2です。ポイントを使い切るか、手動で月を進めます。";
    document.getElementById("action-history-section").hidden = true;
    updateDetails(playerDistrict);
    renderNews();
    setActiveTab("domestic");
    saveGame(false);
  }

  function advanceMonth(actionSummary, allowNoAction) {
    if (mode !== "playing" || !gameState) {
      return;
    }

    if (!gameState.cpuTurnProgress) {
      var cpuResult = window.YOKOHAMA_CPU.runTurn(gameState, mapData);
      renderCpuLog(cpuResult.actions);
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
  document.getElementById("load-game").addEventListener("click", loadGame);
  document.getElementById("manual-save").addEventListener("click", function () {
    saveGame(true);
  });
  document.getElementById("advance-month").addEventListener("click", function () {
    advanceMonth();
  });
  document.getElementById("invasion-action").addEventListener("click", performInvasion);
  document.getElementById("join-intervention").addEventListener("click", function () {
    resolveCpuIntervention(true);
  });
  document.getElementById("decline-intervention").addEventListener("click", function () {
    resolveCpuIntervention(false);
  });
  document.querySelectorAll(".game-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      setActiveTab(tab.getAttribute("data-tab"));
    });
  });
  document.getElementById("return-title").addEventListener("click", function () {
    mode = "title";
    gameState = null;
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

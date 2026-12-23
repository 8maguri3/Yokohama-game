window.YOKOHAMA_ONLINE = (function () {
  "use strict";

  var client = null;
  var scriptPromise = null;
  var roomFields = "room_code,status,host_id,guest_id,host_faction,guest_faction,game_state,orders";

  function loadClient() {
    var config = window.YOKOHAMA_SUPABASE_CONFIG;
    if (!config || !config.url || !config.anonKey) {
      return Promise.reject(new Error("js/supabase-config.js にSupabaseのURLとanon keyを設定してください。"));
    }
    if (window.supabase && window.supabase.createClient) {
      client = client || window.supabase.createClient(config.url, config.anonKey);
      return Promise.resolve(client);
    }
    if (!scriptPromise) {
      scriptPromise = new Promise(function (resolve, reject) {
        var script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
        script.onload = resolve;
        script.onerror = function () {
          scriptPromise = null;
          reject(new Error("Supabaseクライアントを読み込めませんでした。ネットワーク接続を確認してください。"));
        };
        document.head.appendChild(script);
      });
    }
    return scriptPromise.then(function () {
      if (!window.supabase || !window.supabase.createClient) {
        throw new Error("Supabaseクライアントが初期化できませんでした。");
      }
      client = client || window.supabase.createClient(config.url, config.anonKey);
      return client;
    });
  }

  function getClient() {
    return loadClient().then(function (supabase) {
      return supabase.auth.getSession().then(function (result) {
        if (result.error) {
          throw result.error;
        }
        if (result.data.session) {
          return supabase;
        }
        return supabase.auth.signInAnonymously().then(function (signInResult) {
          if (signInResult.error) {
            throw signInResult.error;
          }
          return supabase;
        });
      });
    });
  }

  function callRpc(name, parameters) {
    return getClient().then(function (supabase) {
      return supabase.rpc(name, parameters).then(function (result) {
        if (result.error) {
          throw result.error;
        }
        return result.data;
      });
    });
  }

  function getRoom(roomCode) {
    return getClient().then(function (supabase) {
      return supabase.from("online_rooms").select(roomFields)
        .eq("room_code", roomCode).single().then(function (result) {
          if (result.error) {
            throw result.error;
          }
          return result.data;
        });
    });
  }

  return {
    createRoom: function (roomCode, factionId, gameState) {
      return callRpc("create_online_room", {
        p_room_code: roomCode,
        p_host_faction: factionId,
        p_game_state: gameState
      });
    },
    joinRoom: function (roomCode, factionId) {
      return callRpc("join_online_room", {
        p_room_code: roomCode,
        p_guest_faction: factionId
      });
    },
    getRoom: getRoom,
    submitOrder: function (roomCode, factionId, turn, order) {
      return callRpc("submit_online_order", {
        p_room_code: roomCode,
        p_faction_id: factionId,
        p_turn: turn,
        p_order: order
      });
    },
    publishTurn: function (roomCode, turn, gameState) {
      return callRpc("publish_online_turn", {
        p_room_code: roomCode,
        p_expected_turn: turn,
        p_game_state: gameState
      });
    },
    getUserId: function () {
      return getClient().then(function (supabase) {
        return supabase.auth.getUser().then(function (result) {
          if (result.error) {
            throw result.error;
          }
          return result.data.user.id;
        });
      });
    }
  };
}());

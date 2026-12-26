(function installEmuHubWebOSNativeBridge(global) {
  "use strict";

  var WHEEL_APP_ID = "com.thec0de.emuhub.webos";
  var NATIVE_APP_ID = "com.retroarch.webos";
  var CONTROL_APP_ID = "com.thec0de.emuhub.webos.control";
  var APPLICATION_MANAGER = "luna://com.webos.applicationManager";
  var STORAGE_STATUS_ENDPOINT =
    "luna://com.thec0de.emuhub.webos.storage/getStorageStatus";
  var GAME_PROTECTION_SERVICE =
    "luna://com.thec0de.emuhub.webos.storage";
  var SESSION_ENDPOINT = "/api/webos-native/session";
  var WEBOS_SESSION_MARKER_KEY = "emuhub.client.webos";
  var CLOSE_OTHERS_PREF_KEY = "emuhub.webos.closeOtherApps";
  var EXTERNAL_STORAGE_PREF_KEY = "emuhub.webos.externalStorage";
  var ALLOW_GAME_SCREENSAVER_PREF_KEY = "emuhub.webos.allowGameScreensaver";
  var GAME_SCREENSAVER_MINUTES_PREF_KEY = "emuhub.webos.gameScreensaverMinutes";
  var GAME_SCREENSAVER_MINUTES = [10, 15, 30, 60];
  var DREAMCAST_QUALITY_PREF_KEY = "emuhub.webos.dreamcastQuality";
  var DREAMCAST_WIDESCREEN_PREF_KEY = "emuhub.webos.dreamcastWidescreen";
  var DREAMCAST_QUALITY_VALUES = ["performance", "balanced", "quality"];
  var PSP_QUALITY_PREF_KEY = "emuhub.webos.pspQuality";
  var DOLPHIN_QUALITY_PREF_KEY = "emuhub.webos.dolphinQuality";
  var GAMECUBE_WIDESCREEN_PREF_KEY = "emuhub.webos.gamecubeWidescreen";
  var MODERN_QUALITY_VALUES = ["performance", "balanced"];
  var NATIVE_KEEP_AWAKE_ID = "emuhub-webos-native-keepalive";
  var NATIVE_KEEP_AWAKE_SOURCE = "/client/webos/screensaver-keepalive.mp4";
  var SESSION_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
  var CALL_TIMEOUT_MS = 5000;
  var GAME_PROTECTION_START_TIMEOUT_MS = 125000;
  var NATIVE_FOREGROUND_TIMEOUT_MS = 180000;
  var NATIVE_FOREGROUND_POLL_MS = 300;
  var NATIVE_MEDIA_GUARD_MS = 200;
  var menuRoot = null;
  var menuButton = null;
  var menuGamepadInterval = null;
  var menuGamepadSource = null;
  var menuGamepadGateInstalled = false;
  var storageStatusRequest = null;
  var storageStatusCheckedAt = 0;
  var nativeLaunchPending = false;
  var nativeLaunchSawHidden = false;
  var nativeCleanupRequest = null;
  var nativeKeepAwakeVideo = null;
  var nativeKeepAwakeReleaseTimer = null;
  var nativeMediaGuardInterval = null;
  var nativeGameProtectionBridge = null;
  var nativeFetch = typeof global.fetch === "function"
    ? global.fetch.bind(global)
    : null;

  function bridgeError(code, detail) {
    var error = new Error(code);
    error.code = code;
    if (detail !== undefined) error.detail = detail;
    return error;
  }

  function hasHostedWheelMarker() {
    var search = new URLSearchParams(global.location.search || "");
    if (
      search.get("client") === "webos" ||
      search.get("shell") === "lg-webos" ||
      (
        search.get("clientPerformance") === "webos-tv" &&
        search.get("clientCoreLane") === "lg-webos"
      )
    ) {
      try {
        global.sessionStorage.setItem(WEBOS_SESSION_MARKER_KEY, "1");
      } catch (_error) {}
      return true;
    }
    try {
      return global.sessionStorage.getItem(WEBOS_SESSION_MARKER_KEY) === "1";
    } catch (_error) {
      return false;
    }
  }

  function isHostedWebOSWheel() {
    return (
      hasHostedWheelMarker() &&
      typeof global.PalmServiceBridge === "function" &&
      global.PalmSystem &&
      global.PalmSystem.identifier === WHEEL_APP_ID
    );
  }

  function installNativeClientFetchHeaders() {
    if (!nativeFetch || !global.Request || !global.Headers) return;
    global.fetch = function webOsNativeFetch(input, init) {
      if (!isHostedWebOSWheel()) return nativeFetch(input, init);
      var request = new global.Request(input, init);
      var requestUrl;
      try {
        requestUrl = new URL(request.url, global.location.href);
      } catch (_error) {
        return nativeFetch(request);
      }
      if (
        requestUrl.origin === global.location.origin
        && requestUrl.pathname.indexOf("/api/") === 0
      ) {
        var headers = new global.Headers(request.headers);
        if (!headers.has("X-EmuHub-Client")) {
          headers.set("X-EmuHub-Client", "lg-webos-native");
        }
        request = new global.Request(request, { headers: headers });
      }
      return nativeFetch(request);
    };
  }

  function lunaCallUri(uri, parameters, timeoutMilliseconds) {
    return new Promise(function lunaPromise(resolve, reject) {
      if (!isHostedWebOSWheel()) {
        reject(bridgeError("native-bridge-unavailable"));
        return;
      }

      var settled = false;
      var bridge = new global.PalmServiceBridge();
      var timer = global.setTimeout(function onTimeout() {
        if (settled) return;
        settled = true;
        reject(bridgeError("native-luna-timeout"));
      }, timeoutMilliseconds || CALL_TIMEOUT_MS);

      bridge.onservicecallback = function onServiceCallback(payload) {
        if (settled) return;
        settled = true;
        global.clearTimeout(timer);

        var response;
        try {
          response = JSON.parse(payload);
        } catch (_error) {
          reject(bridgeError("native-luna-invalid-response"));
          return;
        }

        if (response.returnValue === false || response.errorCode) {
          reject(
            bridgeError("native-luna-failure", {
              errorCode: response.errorCode || null,
              errorText: response.errorText || null,
            }),
          );
          return;
        }
        resolve(response);
      };

      bridge.call(uri, JSON.stringify(parameters || {}));
    });
  }

  function lunaCall(method, parameters) {
    return lunaCallUri(APPLICATION_MANAGER + "/" + method, parameters);
  }

  function validateSessionId(value) {
    var sessionId = String(value || "");
    if (!SESSION_PATTERN.test(sessionId)) {
      throw bridgeError("native-session-invalid");
    }
    return sessionId;
  }

  function readWebOsModelName() {
    var rawDeviceInfo = global.PalmSystem && global.PalmSystem.deviceInfo;
    if (!rawDeviceInfo) return "";
    try {
      var deviceInfo = typeof rawDeviceInfo === "string"
        ? JSON.parse(rawDeviceInfo)
        : rawDeviceInfo;
      var modelName = String(deviceInfo && deviceInfo.modelName || "").trim();
      return /^[A-Za-z0-9._-]{1,128}$/.test(modelName) ? modelName : "";
    } catch (_error) {
      return "";
    }
  }

  function delay(milliseconds) {
    return new Promise(function delayPromise(resolve) {
      global.setTimeout(resolve, milliseconds);
    });
  }

  function nativeSurfaceIsHidden() {
    return Boolean(
      global.document && global.document.visibilityState === "hidden"
    );
  }

  function stopNativeMediaGuard() {
    if (nativeMediaGuardInterval !== null) {
      global.clearInterval(nativeMediaGuardInterval);
      nativeMediaGuardInterval = null;
    }
  }

  function stopNativeKeepAwake() {
    stopNativeMediaGuard();
    if (nativeKeepAwakeReleaseTimer !== null) {
      global.clearTimeout(nativeKeepAwakeReleaseTimer);
      nativeKeepAwakeReleaseTimer = null;
    }
    var video = nativeKeepAwakeVideo;
    nativeKeepAwakeVideo = null;
    if (!video) return;
    try {
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
    } catch (_error) {}
  }

  function scheduleNativeKeepAwakeRelease() {
    if (nativeKeepAwakeReleaseTimer !== null) {
      global.clearTimeout(nativeKeepAwakeReleaseTimer);
      nativeKeepAwakeReleaseTimer = null;
    }
    if (!readAllowGameScreensaverPreference()) return;
    var minutes = readGameScreensaverMinutesPreference();
    nativeKeepAwakeReleaseTimer = global.setTimeout(function releaseKeepAwake() {
      nativeKeepAwakeReleaseTimer = null;
      stopNativeKeepAwake();
    }, minutes * 60 * 1000);
  }

  function pauseWheelMedia() {
    if (!global.document || !global.document.querySelectorAll) return;
    Array.from(global.document.querySelectorAll("video, audio")).forEach(
      function pauseMedia(media) {
        if (media === nativeKeepAwakeVideo) return;
        try {
          media.pause();
        } catch (_error) {}
      }
    );
  }

  function startNativeMediaGuard() {
    pauseWheelMedia();
    if (nativeMediaGuardInterval !== null) {
      global.clearInterval(nativeMediaGuardInterval);
    }
    nativeMediaGuardInterval = global.setInterval(
      pauseWheelMedia,
      NATIVE_MEDIA_GUARD_MS
    );
  }

  async function startNativeKeepAwake() {
    if (
      !global.document ||
      !global.document.body ||
      typeof global.document.createElement !== "function"
    ) {
      return { started: false };
    }

    if (nativeKeepAwakeVideo) {
      startNativeMediaGuard();
      try {
        await nativeKeepAwakeVideo.play();
        return { started: true };
      } catch (_error) {
        stopNativeKeepAwake();
        return { started: false };
      }
    }
    var video = global.document.createElement("video");
    video.id = NATIVE_KEEP_AWAKE_ID;
    video.src = NATIVE_KEEP_AWAKE_SOURCE;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = "auto";
    video.setAttribute("aria-hidden", "true");
    video.setAttribute("tabindex", "-1");
    Object.assign(video.style, {
      position: "fixed",
      inset: "0",
      width: "100vw",
      height: "100vh",
      objectFit: "fill",
      opacity: "0.001",
      pointerEvents: "none",
      zIndex: "0",
    });
    global.document.body.prepend(video);
    nativeKeepAwakeVideo = video;
    startNativeMediaGuard();
    try {
      await video.play();
      return { started: true };
    } catch (_error) {
      stopNativeKeepAwake();
      return { started: false };
    }
  }

  async function waitForNativeForeground() {
    var deadline = Date.now() + NATIVE_FOREGROUND_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (nativeSurfaceIsHidden()) return;
      try {
        var foreground = await lunaCall("getForegroundAppInfo", {});
        if (
          foreground &&
          (foreground.appId === NATIVE_APP_ID || foreground.id === NATIVE_APP_ID)
        ) {
          return;
        }
      } catch (_error) {
        if (nativeSurfaceIsHidden()) return;
      }
      await delay(NATIVE_FOREGROUND_POLL_MS);
    }
    throw bridgeError("native-app-not-visible", {
      message: "The native core exited before reaching the TV screen.",
    });
  }

  async function requestSession(request) {
    if (!isHostedWebOSWheel()) {
      throw bridgeError("native-bridge-unavailable");
    }

    var useExternalStorage = readExternalStoragePreference();
    if (useExternalStorage) {
      try {
        var storageStatus = await requestStorageStatus();
        useExternalStorage = Boolean(storageStatus && storageStatus.ready);
      } catch (_error) {
        useExternalStorage = false;
      }
      if (!useExternalStorage) writeExternalStoragePreference(false);
    }
    var requestPayload = Object.assign({}, request || {});
    var requestSystem = String(requestPayload.systemId || requestPayload.system || "");
    requestPayload.settings = Object.assign({}, requestPayload.settings || {}, {
      externalStorage: useExternalStorage,
      dreamcastQuality: readDreamcastQualityPreference(),
      dreamcastWidescreen: readDreamcastWidescreenPreference(),
      pspQuality: readPspQualityPreference(),
      dolphinQuality: readDolphinQualityPreference(),
      dolphinWidescreen: requestSystem === "wii"
        ? true
        : readGamecubeWidescreenPreference(),
    });
    var webOsModelName = readWebOsModelName();
    if (webOsModelName) requestPayload.settings.webOsModelName = webOsModelName;
    var response = await global.fetch(SESSION_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-EmuHub-Client": "lg-webos-native",
      },
      body: JSON.stringify(requestPayload),
    });
    if (!response.ok) {
      var responsePayload = null;
      try {
        responsePayload = await response.json();
      } catch (_error) {}
      throw bridgeError("native-session-request-failed", {
        status: response.status,
        code: responsePayload && responsePayload.code,
        message: responsePayload && responsePayload.error,
      });
    }

    var payload = await response.json();
    return validateSessionId(payload && payload.sessionId);
  }

  async function launchSession(sessionId) {
    var normalizedSessionId = validateSessionId(sessionId);
    var status = await lunaCall("getAppLoadStatus", {
      appId: NATIVE_APP_ID,
    });
    if (!status.exist) {
      throw bridgeError("native-app-missing");
    }

    await startNativeGameProtection();
    await startNativeKeepAwake();
    try {
      nativeLaunchPending = true;
      nativeLaunchSawHidden = nativeSurfaceIsHidden();
      await lunaCall("launch", {
        id: NATIVE_APP_ID,
        params: {
          emuhubMode: "native-session",
          emuhubSession: normalizedSessionId,
        },
      });
      await waitForNativeForeground();
      stopNativeMediaGuard();
      scheduleNativeKeepAwakeRelease();
    } catch (error) {
      nativeLaunchPending = false;
      nativeLaunchSawHidden = false;
      stopNativeKeepAwake();
      await stopNativeGameProtection().catch(function ignoreProtectionStopFailure() {});
      await cleanupNativeRuntime().catch(function ignoreCleanupFailure() {});
      throw error;
    }
    return { launched: true };
  }

  async function cleanupNativeRuntime() {
    stopNativeKeepAwake();
    stopNativeGameProtection().catch(function ignoreProtectionStopFailure() {});
    if (nativeCleanupRequest) return nativeCleanupRequest;
    nativeCleanupRequest = lunaCall("launch", {
      id: NATIVE_APP_ID,
      params: { emuhubMode: "cleanup-only" },
    }).then(function cleanupRequested() {
      return { requested: true };
    }).finally(function cleanupFinished() {
      nativeCleanupRequest = null;
    });
    return nativeCleanupRequest;
  }

  function installNativeLifecycleCleanup() {
    if (!global.document || !global.document.addEventListener) return;
    global.document.addEventListener("visibilitychange", function onVisibilityChange() {
      if (!nativeLaunchPending) return;
      if (global.document.visibilityState === "hidden") {
        nativeLaunchSawHidden = true;
        return;
      }
      if (!nativeLaunchSawHidden) return;
      nativeLaunchPending = false;
      nativeLaunchSawHidden = false;
      stopNativeKeepAwake();
      stopNativeGameProtection().catch(function ignoreProtectionStopFailure() {});
      cleanupNativeRuntime().catch(function ignoreReturnCleanupFailure() {});
    });
    if (typeof global.addEventListener === "function") {
      global.addEventListener("pagehide", stopNativeKeepAwake, { once: true });
    }
  }

  async function requestAndLaunch(request) {
    await startNativeKeepAwake();
    try {
      var sessionId = await requestSession(request);
      return await launchSession(sessionId);
    } catch (error) {
      stopNativeKeepAwake();
      throw error;
    }
  }

  function releaseNativeGameProtectionSubscription() {
    var bridge = nativeGameProtectionBridge;
    nativeGameProtectionBridge = null;
    if (!bridge || typeof bridge.cancel !== "function") return;
    try {
      bridge.cancel();
    } catch (_error) {}
  }

  function startNativeGameProtection() {
    if (!isHostedWebOSWheel()) {
      return Promise.reject(bridgeError("native-bridge-unavailable"));
    }
    releaseNativeGameProtectionSubscription();
    return new Promise(function gameProtectionPromise(resolve, reject) {
      var settled = false;
      var bridge = new global.PalmServiceBridge();
      nativeGameProtectionBridge = bridge;
      var timer = global.setTimeout(function onProtectionTimeout() {
        if (settled) return;
        settled = true;
        releaseNativeGameProtectionSubscription();
        reject(bridgeError("native-game-protection-timeout"));
      }, GAME_PROTECTION_START_TIMEOUT_MS);

      bridge.onservicecallback = function onProtectionStatus(payload) {
        var response;
        try {
          response = JSON.parse(payload);
        } catch (_error) {
          if (!settled) {
            settled = true;
            global.clearTimeout(timer);
            releaseNativeGameProtectionSubscription();
            reject(bridgeError("native-luna-invalid-response"));
          }
          return;
        }
        if (response.returnValue === false || response.errorCode) {
          if (!settled) {
            settled = true;
            global.clearTimeout(timer);
            releaseNativeGameProtectionSubscription();
            reject(bridgeError("native-luna-failure", response));
          }
          return;
        }
        if (!settled) {
          settled = true;
          global.clearTimeout(timer);
          resolve(response);
          return;
        }
        if (response.active === false || response.subscribed === false) {
          releaseNativeGameProtectionSubscription();
        }
      };

      bridge.call(
        GAME_PROTECTION_SERVICE + "/startGameProtection",
        JSON.stringify({
          subscribe: true,
          allowScreensaver: readAllowGameScreensaverPreference(),
          releaseAfterMinutes: readGameScreensaverMinutesPreference(),
        }),
      );
    });
  }

  function stopNativeGameProtection() {
    return lunaCallUri(
      GAME_PROTECTION_SERVICE + "/stopGameProtection",
      {},
    ).finally(releaseNativeGameProtectionSubscription);
  }

  async function requestControl(action) {
    var status = await lunaCall("getAppLoadStatus", {
      appId: CONTROL_APP_ID,
    });
    if (!status.exist) {
      throw bridgeError("native-control-missing");
    }
    await lunaCall("launch", {
      id: CONTROL_APP_ID,
      params: {
        emuhubAction: action,
      },
    });
    return { requested: true, action: action };
  }

  async function stopNativeSession() {
    return requestControl("stop-native");
  }

  async function closeOtherApplications() {
    return requestControl("close-others");
  }

  function normalizeStorageStatus(payload) {
    var selected = payload && payload.selected;
    return {
      detected: Boolean(payload && payload.detected),
      ready: Boolean(payload && payload.ready),
      accessVerified: Boolean(payload && payload.accessVerified),
      accessReason: String(payload && payload.accessReason || ""),
      formatSupported: Boolean(payload && payload.formatSupported),
      recommendedFileSystem: String(
        payload && payload.recommendedFileSystem || "exFAT"
      ),
      deviceCount: Math.max(0, Number(payload && payload.deviceCount) || 0),
      partitionCount: Math.max(0, Number(payload && payload.partitionCount) || 0),
      selected: selected ? {
        capacityAvailable: payload.capacityAvailable !== false
          && Number(selected.totalBytes) > 0,
        fileSystem: String(selected.fileSystem || "").toUpperCase(),
        writable: Boolean(selected.writable),
        totalBytes: Math.max(0, Number(selected.totalBytes) || 0),
        freeBytes: Math.max(0, Number(selected.freeBytes) || 0),
      } : null,
    };
  }

  async function requestStorageStatus() {
    var response = await lunaCallUri(STORAGE_STATUS_ENDPOINT, {});
    return normalizeStorageStatus(response);
  }

  function quiesceClientMedia() {
    if (!global.document || !global.document.querySelectorAll) return;
    Array.from(global.document.querySelectorAll("video, audio")).forEach(
      function stopMedia(media) {
        try {
          media.pause();
          media.removeAttribute("src");
          media.load();
        } catch (_error) {}
      },
    );
    Array.from(global.document.querySelectorAll("iframe")).forEach(
      function unloadFrame(frame) {
        try {
          frame.src = "about:blank";
        } catch (_error) {}
      },
    );
    try {
      if (global.speechSynthesis) global.speechSynthesis.cancel();
    } catch (_error) {}
  }

  function closeWheelImmediately() {
    return lunaCallUri(
      APPLICATION_MANAGER + "/dev/closeByAppId",
      {
        id: WHEEL_APP_ID,
        subscribe: false,
      },
      2500,
    ).catch(function fallbackFromDirectWheelClose(error) {
      try {
        if (global.webOS && typeof global.webOS.platformBack === "function") {
          global.webOS.platformBack();
          return { returnValue: true, fallback: "platformBack" };
        }
      } catch (_platformBackError) {}
      throw error;
    });
  }

  function exitEmuHub() {
    stopNativeKeepAwake();
    stopNativeGameProtection().catch(function ignoreProtectionStopFailure() {});
    quiesceClientMedia();
    return requestControl("exit-emuhub").then(
      function onExitHelperStarted(result) {
        closeWheelImmediately().catch(function ignoreDirectCloseFailure() {});
        return result;
      },
      function onExitHelperFailure(error) {
        closeWheelImmediately().catch(function ignoreDirectCloseFailure() {});
        throw error;
      },
    );
  }

  function navigate(path) {
    global.location.assign(path);
  }

  function navigateToAccount() {
    closeClientMenu();
    global.fetch("/api/remote/me", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    }).then(function onAccountStatus(response) {
      navigate(response.ok ? "/profile" : "/login");
    }).catch(function onAccountStatusError() {
      navigate("/login");
    });
  }

  function setMenuStatus(message, isError) {
    if (!menuRoot) return;
    var status = menuRoot.querySelector("[data-emuhub-webos-menu-status]");
    if (!status) return;
    status.textContent = message || "";
    status.dataset.error = isError ? "true" : "false";
  }

  function formatStorageSize(bytes) {
    var value = Math.max(0, Number(bytes) || 0);
    if (value >= 1073741824) return (value / 1073741824).toFixed(1) + " GB";
    if (value >= 1048576) return Math.round(value / 1048576) + " MB";
    return Math.round(value / 1024) + " KB";
  }

  function renderStorageStatus(status) {
    if (!menuRoot) return;
    var detected = menuRoot.querySelector("[data-emuhub-webos-storage-detected]");
    var ready = menuRoot.querySelector("[data-emuhub-webos-storage-ready]");
    var capacity = menuRoot.querySelector("[data-emuhub-webos-storage-capacity]");
    if (!detected || !ready || !capacity) return;

    detected.textContent = status.detected ? "Yes" : "No";
    ready.textContent = status.ready ? "Yes" : "No";
    detected.dataset.ready = status.detected ? "true" : "false";
    ready.dataset.ready = status.ready ? "true" : "false";
    if (!status.detected || !status.selected) {
      capacity.textContent = "No external storage found";
      return;
    }

    var selected = status.selected;
    var deviceLabel = status.deviceCount === 1 ? "USB 1" : "Selected USB";
    var fileSystem = selected.fileSystem ? " · " + selected.fileSystem : "";
    if (!status.accessVerified) {
      capacity.textContent = deviceLabel + fileSystem
        + " - LG Developer Mode blocks app file access";
      return;
    }
    if (!selected.capacityAvailable) {
      capacity.textContent = deviceLabel + fileSystem
        + " · capacity checked when launching";
      return;
    }
    capacity.textContent = deviceLabel + fileSystem + " · "
      + formatStorageSize(selected.freeBytes) + " free of "
      + formatStorageSize(selected.totalBytes);
  }

  function renderStorageStatusError() {
    if (!menuRoot) return;
    var detected = menuRoot.querySelector("[data-emuhub-webos-storage-detected]");
    var ready = menuRoot.querySelector("[data-emuhub-webos-storage-ready]");
    var capacity = menuRoot.querySelector("[data-emuhub-webos-storage-capacity]");
    if (detected) detected.textContent = "Unknown";
    if (ready) ready.textContent = "Unknown";
    if (capacity) capacity.textContent = "Storage status unavailable";
  }

  function refreshStorageStatus(force) {
    if (storageStatusRequest) return storageStatusRequest;
    if (!force && storageStatusCheckedAt && Date.now() - storageStatusCheckedAt < 10000) {
      return Promise.resolve(null);
    }
    if (menuRoot) {
      var capacity = menuRoot.querySelector("[data-emuhub-webos-storage-capacity]");
      if (capacity) capacity.textContent = "Checking external storage...";
    }
    storageStatusRequest = requestStorageStatus().then(function onStorageStatus(status) {
      storageStatusCheckedAt = Date.now();
      renderStorageStatus(status);
      if (!status.ready && menuRoot) {
        var storageToggle = menuRoot.querySelector(
          "[data-emuhub-webos-storage-toggle]"
        );
        if (storageToggle && storageToggle.checked) {
          storageToggle.checked = false;
          writeExternalStoragePreference(false);
        }
      }
      return status;
    }).catch(function onStorageStatusError(error) {
      renderStorageStatusError();
      throw error;
    }).finally(function clearStorageStatusRequest() {
      storageStatusRequest = null;
    });
    return storageStatusRequest;
  }

  function readCloseOthersPreference() {
    try {
      return global.localStorage.getItem(CLOSE_OTHERS_PREF_KEY) !== "false";
    } catch (_error) {
      return true;
    }
  }

  function writeCloseOthersPreference(enabled) {
    try {
      global.localStorage.setItem(CLOSE_OTHERS_PREF_KEY, enabled ? "true" : "false");
    } catch (_error) {}
    requestControl(enabled ? "set-cleanup-enabled" : "set-cleanup-disabled")
      .catch(function ignorePreferenceSyncFailure() {});
  }

  function readExternalStoragePreference() {
    try {
      return global.localStorage.getItem(EXTERNAL_STORAGE_PREF_KEY) === "true";
    } catch (_error) {
      return false;
    }
  }

  function writeExternalStoragePreference(enabled) {
    try {
      global.localStorage.setItem(EXTERNAL_STORAGE_PREF_KEY, enabled ? "true" : "false");
    } catch (_error) {}
  }

  function readAllowGameScreensaverPreference() {
    try {
      return global.localStorage.getItem(ALLOW_GAME_SCREENSAVER_PREF_KEY) === "true";
    } catch (_error) {
      return false;
    }
  }

  function writeAllowGameScreensaverPreference(enabled) {
    try {
      global.localStorage.setItem(
        ALLOW_GAME_SCREENSAVER_PREF_KEY,
        enabled ? "true" : "false",
      );
    } catch (_error) {}
  }

  function readGameScreensaverMinutesPreference() {
    try {
      var minutes = Number(
        global.localStorage.getItem(GAME_SCREENSAVER_MINUTES_PREF_KEY) || 30,
      );
      return GAME_SCREENSAVER_MINUTES.indexOf(minutes) >= 0 ? minutes : 30;
    } catch (_error) {
      return 30;
    }
  }

  function writeGameScreensaverMinutesPreference(minutes) {
    var normalized = Number(minutes);
    if (GAME_SCREENSAVER_MINUTES.indexOf(normalized) < 0) normalized = 30;
    try {
      global.localStorage.setItem(
        GAME_SCREENSAVER_MINUTES_PREF_KEY,
        String(normalized),
      );
    } catch (_error) {}
    return normalized;
  }

  function readDreamcastQualityPreference() {
    try {
      var value = global.localStorage.getItem(DREAMCAST_QUALITY_PREF_KEY) || "quality";
      return DREAMCAST_QUALITY_VALUES.indexOf(value) >= 0 ? value : "quality";
    } catch (_error) {
      return "quality";
    }
  }

  function writeDreamcastQualityPreference(value) {
    var normalized = DREAMCAST_QUALITY_VALUES.indexOf(value) >= 0 ? value : "quality";
    try {
      global.localStorage.setItem(DREAMCAST_QUALITY_PREF_KEY, normalized);
    } catch (_error) {}
    return normalized;
  }

  function readDreamcastWidescreenPreference() {
    try {
      return global.localStorage.getItem(DREAMCAST_WIDESCREEN_PREF_KEY) === "true";
    } catch (_error) {
      return false;
    }
  }

  function writeDreamcastWidescreenPreference(enabled) {
    try {
      global.localStorage.setItem(
        DREAMCAST_WIDESCREEN_PREF_KEY,
        enabled ? "true" : "false",
      );
    } catch (_error) {}
    return Boolean(enabled);
  }

  function readPspQualityPreference() {
    try {
      var value = global.localStorage.getItem(PSP_QUALITY_PREF_KEY) || "performance";
      return MODERN_QUALITY_VALUES.indexOf(value) >= 0 ? value : "performance";
    } catch (_error) {
      return "performance";
    }
  }

  function writePspQualityPreference(value) {
    var normalized = MODERN_QUALITY_VALUES.indexOf(value) >= 0 ? value : "performance";
    try {
      global.localStorage.setItem(PSP_QUALITY_PREF_KEY, normalized);
    } catch (_error) {}
    return normalized;
  }

  function readDolphinQualityPreference() {
    try {
      var value = global.localStorage.getItem(DOLPHIN_QUALITY_PREF_KEY) || "performance";
      return MODERN_QUALITY_VALUES.indexOf(value) >= 0 ? value : "performance";
    } catch (_error) {
      return "performance";
    }
  }

  function writeDolphinQualityPreference(value) {
    var normalized = MODERN_QUALITY_VALUES.indexOf(value) >= 0 ? value : "performance";
    try {
      global.localStorage.setItem(DOLPHIN_QUALITY_PREF_KEY, normalized);
    } catch (_error) {}
    return normalized;
  }

  function readGamecubeWidescreenPreference() {
    try {
      return global.localStorage.getItem(GAMECUBE_WIDESCREEN_PREF_KEY) === "true";
    } catch (_error) {
      return false;
    }
  }

  function writeGamecubeWidescreenPreference(enabled) {
    try {
      global.localStorage.setItem(
        GAMECUBE_WIDESCREEN_PREF_KEY,
        enabled ? "true" : "false",
      );
    } catch (_error) {}
    return Boolean(enabled);
  }

  function closeClientMenu() {
    if (!menuRoot) return;
    menuRoot.hidden = true;
    global.document.documentElement.removeAttribute("data-emuhub-webos-menu-open");
    setMenuStatus("", false);
    if (menuButton) menuButton.focus();
  }

  function openClientMenu() {
    if (!menuRoot) return;
    global.document.documentElement.setAttribute("data-emuhub-webos-menu-open", "true");
    menuRoot.hidden = false;
    refreshStorageStatus(false).catch(function ignoreStorageStatusFailure() {});
    var firstAction = menuRoot.querySelector("button[data-emuhub-webos-action]");
    if (firstAction) firstAction.focus();
  }

  function runMenuAction(action) {
    if (action === "wheel") {
      closeClientMenu();
      navigate("/");
      return;
    }
    if (action === "preferences") {
      closeClientMenu();
      navigate("/profile?tab=preferences");
      return;
    }
    if (action === "account") {
      navigateToAccount();
      return;
    }
    if (action === "reload") {
      global.location.reload();
      return;
    }
    if (action === "storage-refresh") {
      setMenuStatus("Refreshing external storage...", false);
      refreshStorageStatus(true).then(function onStorageRefresh(status) {
        if (!status) return;
        if (status.detected && !status.accessVerified) {
          setMenuStatus("USB detected; native file access is blocked", true);
          return;
        }
        setMenuStatus(
          status.ready ? "External storage is ready" : "No writable large-game storage found",
          !status.ready,
        );
      }).catch(function onStorageRefreshError() {
        setMenuStatus("Could not read external storage", true);
      });
      return;
    }
    if (action === "cleanup") {
      setMenuStatus("Cleaning background apps and native cache...", false);
      Promise.all([closeOtherApplications(), cleanupNativeRuntime()]).then(function onCleanupRequested() {
        setMenuStatus("Cleanup complete", false);
      }).catch(function onCleanupError() {
        setMenuStatus("Could not complete cleanup", true);
      });
      return;
    }
    if (action === "stop") {
      setMenuStatus("Stopping game...", false);
      stopNativeSession().then(function onStopped() {
        setMenuStatus("Stop request sent", false);
      }).catch(function onStopError() {
        setMenuStatus("Could not stop the game", true);
      });
      return;
    }
    if (action === "exit") {
      setMenuStatus("Closing EmuHub...", false);
      exitEmuHub().catch(function onExitError() {
        setMenuStatus("Could not close EmuHub", true);
      });
    }
  }

  function isGamepadButtonPressed(gamepad, index) {
    var button = gamepad && gamepad.buttons && gamepad.buttons[index];
    return Boolean(button && (button.pressed || Number(button.value || 0) > 0.5));
  }

  function clientMenuOwnsInput() {
    return Boolean(
      menuRoot && !menuRoot.hidden &&
      global.document &&
      global.document.documentElement.getAttribute("data-emuhub-webos-menu-open") === "true"
    );
  }

  function neutralMenuGamepad(gamepad) {
    if (!gamepad) return gamepad;
    return Object.assign({}, gamepad, {
      axes: Array.from(gamepad.axes || [], function neutralAxis() { return 0; }),
      buttons: Array.from(gamepad.buttons || [], function neutralButton() {
        return { pressed: false, touched: false, value: 0 };
      }),
    });
  }

  function installMenuGamepadGate() {
    if (
      menuGamepadGateInstalled ||
      !global.navigator ||
      typeof global.navigator.getGamepads !== "function"
    ) return;
    menuGamepadSource = global.navigator.getGamepads.bind(global.navigator);
    try {
      Object.defineProperty(global.navigator, "getGamepads", {
        configurable: true,
        value: function getMenuGatedGamepads() {
          var gamepads = menuGamepadSource();
          if (!clientMenuOwnsInput()) return gamepads;
          return Array.from(gamepads || [], neutralMenuGamepad);
        },
      });
      menuGamepadGateInstalled = true;
    } catch (_error) {
      menuGamepadSource = null;
    }
  }

  function readMenuGamepadState() {
    var state = {
      up: false,
      down: false,
      left: false,
      right: false,
      south: false,
      east: false,
      start: false,
    };
    if (!global.navigator || typeof global.navigator.getGamepads !== "function") return state;
    var gamepads = menuGamepadSource ? menuGamepadSource() : global.navigator.getGamepads();
    if (!gamepads) return state;
    Array.from(gamepads).forEach(function readGamepad(gamepad) {
      if (!gamepad || gamepad.connected === false) return;
      var rawSf30 = String(gamepad.mapping || "").toLowerCase() !== "standard"
        && /8bitdo\s+sf30\s+pro/i.test(String(gamepad.id || ""));
      var axisY = Number(gamepad.axes && gamepad.axes[rawSf30 ? 5 : 1]) || 0;
      var axisX = Number(gamepad.axes && gamepad.axes[rawSf30 ? 4 : 0]) || 0;
      state.up = state.up || isGamepadButtonPressed(gamepad, 12) || axisY < -0.5;
      state.down = state.down || isGamepadButtonPressed(gamepad, 13) || axisY > 0.5;
      state.left = state.left || isGamepadButtonPressed(gamepad, 14) || axisX < -0.5;
      state.right = state.right || isGamepadButtonPressed(gamepad, 15) || axisX > 0.5;
      state.south = state.south || isGamepadButtonPressed(gamepad, rawSf30 ? 1 : 0);
      state.east = state.east || isGamepadButtonPressed(gamepad, rawSf30 ? 0 : 1);
      state.start = state.start || isGamepadButtonPressed(gamepad, rawSf30 ? 11 : 9);
    });
    return state;
  }

  function moveClientMenuFocus(direction) {
    if (!menuRoot) return;
    var actions = Array.from(menuRoot.querySelectorAll("[data-emuhub-webos-focusable]"));
    if (!actions.length) return;
    var currentIndex = actions.indexOf(global.document.activeElement);
    var nextIndex = (currentIndex + direction + actions.length) % actions.length;
    actions[nextIndex].focus();
  }

  function installMenuGamepadInput() {
    if (menuGamepadInterval || !global.navigator) return;
    var initialized = false;
    var previous = readMenuGamepadState();
    menuGamepadInterval = global.setInterval(function pollMenuGamepad() {
      var current = readMenuGamepadState();
      if (!initialized) {
        initialized = true;
        previous = current;
        return;
      }
      if (menuRoot && menuRoot.hidden) {
        if (current.start && !previous.start) openClientMenu();
      } else if (menuRoot) {
        if (current.up && !previous.up) {
          moveClientMenuFocus(-1);
        } else if (current.down && !previous.down) {
          moveClientMenuFocus(1);
        } else if (
          (current.left && !previous.left) ||
          (current.right && !previous.right)
        ) {
          var focusedSelect = global.document.activeElement;
          if (
            focusedSelect &&
            focusedSelect.matches("[data-emuhub-webos-setting-select]")
          ) {
            stepMenuSelect(focusedSelect, current.right ? 1 : -1);
          }
        } else if (current.south && !previous.south) {
          var active = global.document.activeElement;
          if (active && menuRoot.contains(active) && typeof active.click === "function") {
            active.click();
          }
        } else if (current.east && !previous.east) {
          closeClientMenu();
        }
      }
      previous = current;
    }, 40);
  }

  function stepMenuSelect(select, direction) {
    if (!select || select.disabled) return;
    var options = Array.from(select.options || []);
    var currentIndex = Math.max(0, options.indexOf(select.selectedOptions[0]));
    var nextIndex = (currentIndex + direction + options.length) % options.length;
    select.value = options[nextIndex].value;
    select.dispatchEvent(new global.Event("change", { bubbles: true }));
  }

  function installClientMenu() {
    if (!isHostedWebOSWheel() || !global.document || !global.document.body) return;
    if (global.document.querySelector("[data-emuhub-webos-menu-root]")) return;

    var style = global.document.createElement("style");
    style.textContent = [
      "[data-emuhub-webos-menu-button]{position:fixed;right:18px;top:18px;z-index:2147483645;min-width:88px;height:42px;border:1px solid rgba(255,255,255,.35);border-radius:6px;background:rgba(5,7,10,.9);color:#fff;font:700 16px Arial,sans-serif}",
      "[data-emuhub-webos-menu-root]{position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.72);font-family:Arial,sans-serif;color:#fff}",
      "[data-emuhub-webos-menu-root][hidden]{display:none}",
      "[data-emuhub-webos-menu-panel]{box-sizing:border-box;position:absolute;right:0;top:0;width:min(460px,94vw);height:100%;overflow-y:auto;padding:34px 28px;background:#0b0e13;border-left:1px solid rgba(255,255,255,.18)}",
      "[data-emuhub-webos-menu-title]{margin:0 0 24px;font-size:28px;line-height:1.1;letter-spacing:0}",
      "[data-emuhub-webos-menu-actions]{display:grid;gap:10px}",
      "[data-emuhub-webos-action]{width:100%;min-height:56px;padding:0 18px;border:1px solid rgba(255,255,255,.18);border-radius:6px;background:#171c24;color:#fff;text-align:left;font:700 18px Arial,sans-serif}",
      "[data-emuhub-webos-cleanup-pref],[data-emuhub-webos-storage-pref],[data-emuhub-webos-screensaver-pref],[data-emuhub-webos-select-pref]{display:flex;min-height:66px;align-items:center;gap:14px;padding:0 14px;border:1px solid rgba(255,255,255,.18);border-radius:6px;background:#11161d;color:#fff;font:700 16px Arial,sans-serif}",
      "[data-emuhub-webos-select-pref]{justify-content:space-between}",
      "[data-emuhub-webos-setting-select]{min-width:150px;max-width:210px;height:42px;border:1px solid rgba(255,255,255,.3);border-radius:4px;background:#171c24;color:#fff;font:700 16px Arial,sans-serif}",
      "[data-emuhub-webos-storage-status]{display:grid;gap:9px;padding:14px;border:1px solid rgba(255,255,255,.18);border-radius:6px;background:#11161d}",
      "[data-emuhub-webos-storage-row]{display:flex;align-items:center;justify-content:space-between;gap:14px;color:#d9e2ef;font-size:16px}",
      "[data-emuhub-webos-storage-row] strong{color:#fecaca}",
      "[data-emuhub-webos-storage-row] strong[data-ready=true]{color:#a7f3d0}",
      "[data-emuhub-webos-storage-capacity]{margin:2px 0 0;color:#9aa7b8;font-size:14px;line-height:1.35}",
      "[data-emuhub-webos-action=storage-refresh]{min-height:44px;font-size:16px}",
      "[data-emuhub-webos-cleanup-toggle],[data-emuhub-webos-storage-toggle],[data-emuhub-webos-screensaver-toggle]{width:24px;height:24px;flex:0 0 24px;accent-color:#35d9ff}",
      "[data-emuhub-webos-action]:focus,[data-emuhub-webos-menu-button]:focus,[data-emuhub-webos-cleanup-toggle]:focus,[data-emuhub-webos-storage-toggle]:focus,[data-emuhub-webos-screensaver-toggle]:focus,[data-emuhub-webos-setting-select]:focus{outline:4px solid #35d9ff;outline-offset:3px}",
      "[data-emuhub-webos-action=exit]{margin-top:12px;border-color:rgba(248,113,113,.55);color:#fecaca}",
      "[data-emuhub-webos-menu-status]{min-height:28px;margin:20px 0 0;color:#a7f3d0;font-size:16px}",
      "[data-emuhub-webos-menu-status][data-error=true]{color:#fecaca}",
    ].join("");
    global.document.head.appendChild(style);

    menuButton = global.document.createElement("button");
    menuButton.type = "button";
    menuButton.textContent = "Menu";
    menuButton.title = "EmuHub menu";
    menuButton.setAttribute("data-emuhub-webos-menu-button", "true");
    menuButton.addEventListener("click", openClientMenu);

    menuRoot = global.document.createElement("div");
    menuRoot.hidden = true;
    global.document.documentElement.removeAttribute("data-emuhub-webos-menu-open");
    menuRoot.setAttribute("data-emuhub-webos-menu-root", "true");
    menuRoot.innerHTML = [
      '<section data-emuhub-webos-menu-panel role="dialog" aria-modal="true" aria-label="EmuHub settings">',
      '<h2 data-emuhub-webos-menu-title>EmuHub settings</h2>',
      '<div data-emuhub-webos-menu-actions>',
      '<button type="button" data-emuhub-webos-focusable data-emuhub-webos-action="wheel">Return to wheel</button>',
      '<button type="button" data-emuhub-webos-focusable data-emuhub-webos-action="stop">Stop running game</button>',
      '<label data-emuhub-webos-cleanup-pref>',
      '<input type="checkbox" data-emuhub-webos-focusable data-emuhub-webos-cleanup-toggle>',
      '<span>Close other applications when starting EmuHub</span>',
      '</label>',
      '<label data-emuhub-webos-storage-pref>',
      '<input type="checkbox" data-emuhub-webos-focusable data-emuhub-webos-storage-toggle>',
      '<span>Use USB storage for large games</span>',
      '</label>',
      '<label data-emuhub-webos-screensaver-pref>',
      '<input type="checkbox" data-emuhub-webos-focusable data-emuhub-webos-screensaver-toggle>',
      '<span>Allow screensaver during games</span>',
      '</label>',
      '<label data-emuhub-webos-select-pref>',
      '<span>Release protection after</span>',
      '<select data-emuhub-webos-focusable data-emuhub-webos-setting-select data-emuhub-webos-screensaver-delay>',
      '<option value="10">10 minutes</option>',
      '<option value="15">15 minutes</option>',
      '<option value="30">30 minutes</option>',
      '<option value="60">1 hour</option>',
      '</select>',
      '</label>',
      '<label data-emuhub-webos-select-pref>',
      '<span>Dreamcast render quality</span>',
      '<select data-emuhub-webos-focusable data-emuhub-webos-setting-select data-emuhub-webos-dreamcast-quality>',
      '<option value="performance">Performance 960x720</option>',
      '<option value="balanced">Balanced 1280x960</option>',
      '<option value="quality">Quality 1440x1080</option>',
      '</select>',
      '</label>',
      '<label data-emuhub-webos-select-pref>',
      '<span>Dreamcast aspect</span>',
      '<select data-emuhub-webos-focusable data-emuhub-webos-setting-select data-emuhub-webos-dreamcast-widescreen>',
      '<option value="false">Original 4:3</option>',
      '<option value="true">Supported widescreen</option>',
      '</select>',
      '</label>',
      '<label data-emuhub-webos-select-pref>',
      '<span>PSP render quality</span>',
      '<select data-emuhub-webos-focusable data-emuhub-webos-setting-select data-emuhub-webos-psp-quality>',
      '<option value="performance">Native 480x272</option>',
      '<option value="balanced">Sharper 960x544</option>',
      '</select>',
      '</label>',
      '<label data-emuhub-webos-select-pref>',
      '<span>GameCube / Wii render quality</span>',
      '<select data-emuhub-webos-focusable data-emuhub-webos-setting-select data-emuhub-webos-dolphin-quality>',
      '<option value="performance">Native 1x</option>',
      '<option value="balanced">Sharper 2x</option>',
      '</select>',
      '</label>',
      '<label data-emuhub-webos-select-pref>',
      '<span>GameCube aspect</span>',
      '<select data-emuhub-webos-focusable data-emuhub-webos-setting-select data-emuhub-webos-gamecube-widescreen>',
      '<option value="false">Original 4:3</option>',
      '<option value="true">Supported widescreen</option>',
      '</select>',
      '</label>',
      '<section data-emuhub-webos-storage-status aria-label="External storage status">',
      '<div data-emuhub-webos-storage-row><span>Detected</span><strong data-emuhub-webos-storage-detected>Checking...</strong></div>',
      '<div data-emuhub-webos-storage-row><span>Native game access</span><strong data-emuhub-webos-storage-ready>Checking...</strong></div>',
      '<div data-emuhub-webos-storage-row><span>Recommended format</span><strong data-ready="true">exFAT</strong></div>',
      '<p data-emuhub-webos-storage-capacity aria-live="polite">Checking external storage...</p>',
      '<button type="button" data-emuhub-webos-focusable data-emuhub-webos-action="storage-refresh">Refresh storage</button>',
      '</section>',
      '<button type="button" data-emuhub-webos-focusable data-emuhub-webos-action="cleanup">Clean up now</button>',
      '<button type="button" data-emuhub-webos-focusable data-emuhub-webos-action="account">Account / Sign in</button>',
      '<button type="button" data-emuhub-webos-focusable data-emuhub-webos-action="preferences">Player preferences</button>',
      '<button type="button" data-emuhub-webos-focusable data-emuhub-webos-action="reload">Reload EmuHub</button>',
      '<button type="button" data-emuhub-webos-focusable data-emuhub-webos-action="exit">Exit EmuHub</button>',
      '</div>',
      '<p data-emuhub-webos-menu-status aria-live="polite"></p>',
      '</section>',
    ].join("");
    menuRoot.addEventListener("click", function onMenuClick(event) {
      if (event.target === menuRoot) {
        closeClientMenu();
        return;
      }
      var actionButton = event.target.closest("button[data-emuhub-webos-action]");
      if (actionButton) runMenuAction(actionButton.dataset.emuhubWebosAction);
    });
    [
      "click", "dblclick", "mousedown", "mouseup", "pointerdown", "pointerup",
      "touchstart", "touchend", "wheel",
    ].forEach(function isolateMenuPointerEvent(eventName) {
      menuRoot.addEventListener(eventName, function stopMenuEventAtOverlay(event) {
        event.stopPropagation();
      });
    });
    global.document.body.appendChild(menuButton);
    global.document.body.appendChild(menuRoot);
    installMenuGamepadGate();
    installMenuGamepadInput();
    var cleanupToggle = menuRoot.querySelector("[data-emuhub-webos-cleanup-toggle]");
    cleanupToggle.checked = readCloseOthersPreference();
    cleanupToggle.addEventListener("change", function onCleanupPreferenceChange() {
      writeCloseOthersPreference(cleanupToggle.checked);
      setMenuStatus(
        cleanupToggle.checked ? "Background cleanup enabled" : "Background cleanup disabled",
        false,
      );
    });
    var storageToggle = menuRoot.querySelector("[data-emuhub-webos-storage-toggle]");
    storageToggle.checked = readExternalStoragePreference();
    storageToggle.addEventListener("change", function onStoragePreferenceChange() {
      if (!storageToggle.checked) {
        writeExternalStoragePreference(false);
        setMenuStatus("USB storage disabled", false);
        return;
      }
      setMenuStatus("Checking external storage...", false);
      refreshStorageStatus(true).then(function onStoragePreferenceStatus(status) {
        if (!status || !status.ready) {
          storageToggle.checked = false;
          writeExternalStoragePreference(false);
          setMenuStatus(
            status && status.detected
              ? "USB detected; native file access is blocked"
              : "No writable large-game storage found",
            true,
          );
          return;
        }
        writeExternalStoragePreference(true);
        setMenuStatus("USB storage enabled", false);
      }).catch(function onStoragePreferenceError() {
        storageToggle.checked = false;
        writeExternalStoragePreference(false);
        setMenuStatus("Could not verify external storage", true);
      });
    });
    var screensaverToggle = menuRoot.querySelector(
      "[data-emuhub-webos-screensaver-toggle]",
    );
    var screensaverDelay = menuRoot.querySelector(
      "[data-emuhub-webos-screensaver-delay]",
    );
    screensaverToggle.checked = readAllowGameScreensaverPreference();
    screensaverDelay.value = String(readGameScreensaverMinutesPreference());
    screensaverDelay.disabled = !screensaverToggle.checked;
    screensaverToggle.addEventListener("change", function onScreensaverPreferenceChange() {
      writeAllowGameScreensaverPreference(screensaverToggle.checked);
      screensaverDelay.disabled = !screensaverToggle.checked;
      setMenuStatus(
        screensaverToggle.checked
          ? "Screensaver enabled after " + screensaverDelay.value + " minutes"
          : "Screensaver blocked during gameplay",
        false,
      );
    });
    screensaverDelay.addEventListener("change", function onScreensaverDelayChange() {
      var minutes = writeGameScreensaverMinutesPreference(screensaverDelay.value);
      setMenuStatus("Screensaver release set to " + minutes + " minutes", false);
    });
    var dreamcastQuality = menuRoot.querySelector(
      "[data-emuhub-webos-dreamcast-quality]",
    );
    var dreamcastWidescreen = menuRoot.querySelector(
      "[data-emuhub-webos-dreamcast-widescreen]",
    );
    dreamcastQuality.value = readDreamcastQualityPreference();
    dreamcastWidescreen.value = String(readDreamcastWidescreenPreference());
    dreamcastQuality.addEventListener("change", function onDreamcastQualityChange() {
      var quality = writeDreamcastQualityPreference(dreamcastQuality.value);
      setMenuStatus("Dreamcast quality set to " + quality, false);
    });
    dreamcastWidescreen.addEventListener("change", function onDreamcastWidescreenChange() {
      var enabled = writeDreamcastWidescreenPreference(
        dreamcastWidescreen.value === "true",
      );
      setMenuStatus(
        enabled ? "Dreamcast supported widescreen enabled" : "Dreamcast original 4:3 enabled",
        false,
      );
    });
    var pspQuality = menuRoot.querySelector("[data-emuhub-webos-psp-quality]");
    var dolphinQuality = menuRoot.querySelector("[data-emuhub-webos-dolphin-quality]");
    var gamecubeWidescreen = menuRoot.querySelector(
      "[data-emuhub-webos-gamecube-widescreen]",
    );
    pspQuality.value = readPspQualityPreference();
    dolphinQuality.value = readDolphinQualityPreference();
    gamecubeWidescreen.value = String(readGamecubeWidescreenPreference());
    pspQuality.addEventListener("change", function onPspQualityChange() {
      var quality = writePspQualityPreference(pspQuality.value);
      setMenuStatus("PSP quality set to " + quality, false);
    });
    dolphinQuality.addEventListener("change", function onDolphinQualityChange() {
      var quality = writeDolphinQualityPreference(dolphinQuality.value);
      setMenuStatus("GameCube / Wii quality set to " + quality, false);
    });
    gamecubeWidescreen.addEventListener("change", function onGamecubeWidescreenChange() {
      var enabled = writeGamecubeWidescreenPreference(
        gamecubeWidescreen.value === "true",
      );
      setMenuStatus(
        enabled ? "GameCube supported widescreen enabled" : "GameCube original 4:3 enabled",
        false,
      );
    });

    global.document.addEventListener("keydown", function onClientMenuKey(event) {
      var key = event.key || "";
      var keyCode = event.keyCode || event.which;
      var isBackKey = key === "Escape" || key === "Backspace" || keyCode === 461;
      if (
        menuRoot.hidden &&
        (key === "F1" || key === "Menu" || keyCode === 457 || isBackKey)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        openClientMenu();
        return;
      }
      if (menuRoot.hidden) return;
      var activeElement = global.document.activeElement;
      var isConfirmKey = key === "Enter" || key === " " || keyCode === 13;
      if (isConfirmKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (
          !event.repeat &&
          activeElement &&
          menuRoot.contains(activeElement) &&
          typeof activeElement.click === "function"
        ) {
          activeElement.click();
        }
        return;
      }
      if (
        (key === "ArrowLeft" || key === "ArrowRight") &&
        activeElement &&
        activeElement.matches("[data-emuhub-webos-setting-select]")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        stepMenuSelect(activeElement, key === "ArrowRight" ? 1 : -1);
        return;
      }
      if (isBackKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeClientMenu();
        return;
      }
      if (key !== "ArrowUp" && key !== "ArrowDown") {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      var actions = Array.from(menuRoot.querySelectorAll("[data-emuhub-webos-focusable]"));
      var currentIndex = actions.indexOf(global.document.activeElement);
      var direction = key === "ArrowDown" ? 1 : -1;
      var nextIndex = (currentIndex + direction + actions.length) % actions.length;
      event.preventDefault();
      event.stopImmediatePropagation();
      actions[nextIndex].focus();
    }, true);
  }

  installNativeLifecycleCleanup();
  installNativeClientFetchHeaders();

  if (global.document) {
    if (global.document.readyState === "loading") {
      global.document.addEventListener("DOMContentLoaded", installClientMenu, { once: true });
    } else {
      installClientMenu();
    }
  }

  global.EmuHubWebOSNativeBridge = Object.freeze({
    cleanupNativeRuntime: cleanupNativeRuntime,
    closeOtherApplications: closeOtherApplications,
    closeClientMenu: closeClientMenu,
    exitEmuHub: exitEmuHub,
    isAvailable: isHostedWebOSWheel,
    launchSession: launchSession,
    openClientMenu: openClientMenu,
    requestAndLaunch: requestAndLaunch,
    requestSession: requestSession,
    requestStorageStatus: requestStorageStatus,
    stopNativeSession: stopNativeSession,
  });
})(window);

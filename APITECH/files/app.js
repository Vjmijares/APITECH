/* ===========================================================
   APITECH - app.js
   Beehive Weather Intelligence by OMG Orchard

   This file is written using BASIC JavaScript:
   - regular "function" keyword (no arrow functions)
   - "var" and simple "let" (no destructuring)
   - normal for-loops and if/else statements
   - manual string building (no template literal tricks)
   - Database: Supabase (free, cloud-based, works on any device)
=========================================================== */


/* ===========================================================
   PART 1: DRAW THE HONEYCOMB BACKGROUND
=========================================================== */

function drawHexBackground() {
  var svg = document.getElementById("hex-svg");
  var i;
  for (i = 0; i < 60; i++) {
    var col = i % 7;
    var row = Math.floor(i / 7);
    var x = col * 76;
    if (row % 2 === 1) {
      x = x + 38;
    }
    var y = row * 64;

    var points =
      x + "," + (y - 30) + " " +
      (x + 26) + "," + (y - 15) + " " +
      (x + 26) + "," + (y + 15) + " " +
      x + "," + (y + 30) + " " +
      (x - 26) + "," + (y + 15) + " " +
      (x - 26) + "," + (y - 15);

    var poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    poly.setAttribute("points", points);
    poly.setAttribute("fill", "#FFB800");
    svg.appendChild(poly);
  }
}

drawHexBackground();


/* ===========================================================
   PART 2: SUPABASE DATABASE CONNECTION (for user accounts)

   Supabase is a free cloud database. It stores your user
   accounts so the same login works on phone, tablet, or PC.

   SETUP (one time, free):
   1. Go to https://supabase.com and make a free account
   2. Create a New Project
   3. Go to Settings > API
   4. Copy "Project URL" and "anon public" key
   5. Paste them in APITECH.html (look for SUPABASE_URL)
   6. In Supabase: Authentication > Settings >
      turn OFF "Confirm email" so sign up works instantly
=========================================================== */

// Check if the developer has filled in their Supabase keys
function isSupabaseConfigured() {
  var url = window.SUPABASE_URL;
  var key = window.SUPABASE_ANON_KEY;

  if (!url) { return false; }
  if (!key) { return false; }

  url = url.trim();
  key = key.trim();

  if (url.length === 0) { return false; }
  if (key.length === 0) { return false; }
  if (url === "YOUR_SUPABASE_URL_HERE") { return false; }
  if (key === "YOUR_SUPABASE_ANON_KEY_HERE") { return false; }
  if (url.indexOf("https://") !== 0) { return false; }

  return true;
}

// Build the headers needed for every Supabase request
function buildSupabaseHeaders(accessToken) {
  var key = window.SUPABASE_ANON_KEY;
  var headers = {};
  headers["Content-Type"] = "application/json";
  headers["apikey"] = key;

  if (accessToken) {
    headers["Authorization"] = "Bearer " + accessToken;
  } else {
    headers["Authorization"] = "Bearer " + key;
  }
  return headers;
}

// Create a brand new account in Supabase
function supabaseSignUp(email, password, fullName) {
  var url = window.SUPABASE_URL + "/auth/v1/signup";

  var body = {
    email: email,
    password: password,
    data: { name: fullName }
  };

  return fetch(url, {
    method: "POST",
    headers: buildSupabaseHeaders(null),
    body: JSON.stringify(body)
  }).then(function (response) {
    return response.json();
  }).then(function (result) {
    if (result.error) {
      var message = result.error.message;
      if (!message) { message = result.msg; }
      if (!message) { message = "Sign-up failed."; }
      throw new Error(message);
    }

    if (result.access_token) {
      return {
        email: email,
        name: fullName,
        accessToken: result.access_token,
        refreshToken: result.refresh_token
      };
    }

    // Some Supabase projects require email confirmation
    if (result.user && !result.session) {
      throw new Error("CHECK_EMAIL");
    }

    throw new Error("Registration failed. Please try again.");
  });
}

// Sign in an existing account
function supabaseSignIn(email, password) {
  var url = window.SUPABASE_URL + "/auth/v1/token?grant_type=password";

  var body = { email: email, password: password };

  return fetch(url, {
    method: "POST",
    headers: buildSupabaseHeaders(null),
    body: JSON.stringify(body)
  }).then(function (response) {
    return response.json();
  }).then(function (result) {
    if (result.error || result.error_description) {
      var message = result.error_description;
      if (!message) { message = result.error; }
      if (!message) { message = "Login failed."; }
      throw new Error(message);
    }

    var userName = email.split("@")[0];
    if (result.user && result.user.user_metadata && result.user.user_metadata.name) {
      userName = result.user.user_metadata.name;
    }

    return {
      email: email,
      name: userName,
      accessToken: result.access_token,
      refreshToken: result.refresh_token
    };
  });
}

// Use a saved refresh token to log the user back in automatically
function supabaseRefreshSession(refreshToken) {
  var url = window.SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token";
  var body = { refresh_token: refreshToken };

  return fetch(url, {
    method: "POST",
    headers: buildSupabaseHeaders(null),
    body: JSON.stringify(body)
  }).then(function (response) {
    return response.json();
  }).then(function (result) {
    if (result.error || !result.access_token) {
      throw new Error("Session expired");
    }

    var userName = "Beekeeper";
    if (result.user && result.user.user_metadata && result.user.user_metadata.name) {
      userName = result.user.user_metadata.name;
    } else if (result.user && result.user.email) {
      userName = result.user.email.split("@")[0];
    }

    return {
      email: result.user.email,
      name: userName,
      accessToken: result.access_token,
      refreshToken: result.refresh_token
    };
  });
}

// Sign the user out of Supabase
function supabaseSignOut(accessToken) {
  if (!accessToken) {
    return Promise.resolve();
  }
  var url = window.SUPABASE_URL + "/auth/v1/logout";
  return fetch(url, {
    method: "POST",
    headers: buildSupabaseHeaders(accessToken)
  }).catch(function () {
    // ignore network errors on logout
  });
}


/* ===========================================================
   PART 3: SAVE LOGIN SESSION (Remember Me)
   Uses the browser's localStorage so the user stays logged in.
=========================================================== */

var SESSION_STORAGE_KEY = "apitech_session";

function saveSession(sessionData) {
  try {
    var text = JSON.stringify(sessionData);
    localStorage.setItem(SESSION_STORAGE_KEY, text);
  } catch (error) {
    // localStorage might be blocked - ignore
  }
}

function loadSession() {
  try {
    var text = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!text) { return null; }
    return JSON.parse(text);
  } catch (error) {
    return null;
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch (error) {
    // ignore
  }
}


/* ===========================================================
   PART 4: APP STATE
   These variables hold all the data the app needs to remember.
=========================================================== */

var currentUser = null;       // { email, name }
var currentAccessToken = null;
var hiveCoordinates = null;   // { lat, lon }
var hiveLocationName = "";
var currentWeather = null;
var currentAdvisory = null;


/* ===========================================================
   PART 5: SCREEN NAVIGATION
=========================================================== */

function showScreen(screenId) {
  var allScreens = document.querySelectorAll(".screen");
  var i;
  for (i = 0; i < allScreens.length; i++) {
    allScreens[i].classList.remove("active");
  }
  var target = document.getElementById("screen-" + screenId);
  target.classList.add("active");
}


/* ===========================================================
   PART 6: AUTO LOGIN ON PAGE LOAD (if a session was saved)
=========================================================== */

window.addEventListener("DOMContentLoaded", function () {
  tryAutoLogin();
});

function tryAutoLogin() {
  var saved = loadSession();
  if (!saved) { return; }

  var submitButton = document.getElementById("auth-submit-btn");

  // ---- Case A: local-only account (no Supabase) ----
  if (saved.isLocal === true) {
    currentUser = { email: saved.email, name: saved.name };
    finishLogin();
    return;
  }

  // ---- Case B: Supabase account ----
  if (saved.refreshToken && isSupabaseConfigured()) {
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Signing you in...";
    }

    supabaseRefreshSession(saved.refreshToken).then(function (user) {
      saveSession({ isLocal: false, refreshToken: user.refreshToken });
      currentUser = { email: user.email, name: user.name };
      currentAccessToken = user.accessToken;
      finishLogin();
    }).catch(function () {
      clearSession();
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = "Sign In →";
      }
    });
  }
}

function finishLogin() {
  document.getElementById("pin-username").textContent = "👋 " + currentUser.name;
  showScreen("pin");
  initMap();
}


/* ===========================================================
   PART 7: SIGN IN / CREATE ACCOUNT SCREEN
=========================================================== */

var authMode = "login"; // "login" or "register"

function switchAuthMode(mode) {
  authMode = mode;

  var tabButtons = document.querySelectorAll(".tab-btn");
  var i;
  for (i = 0; i < tabButtons.length; i++) {
    var btn = tabButtons[i];
    if (btn.getAttribute("data-tab") === mode) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  }

  var nameField = document.getElementById("field-name");
  if (mode === "register") {
    nameField.classList.remove("hidden");
  } else {
    nameField.classList.add("hidden");
  }

  var submitButton = document.getElementById("auth-submit-btn");
  if (mode === "login") {
    submitButton.textContent = "Sign In →";
  } else {
    submitButton.textContent = "Create Account →";
  }

  document.getElementById("auth-error").classList.add("hidden");
}

function togglePasswordVisibility() {
  var input = document.getElementById("inp-pass");
  var isVisible = input.type === "text";

  if (isVisible) {
    input.type = "password";
  } else {
    input.type = "text";
  }

  var icon = document.getElementById("eye-icon");
  if (isVisible) {
    icon.innerHTML =
      '<path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>';
  } else {
    icon.innerHTML =
      '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
  }
}

function showAuthError(message) {
  var errorBox = document.getElementById("auth-error");
  errorBox.textContent = message;
  errorBox.classList.remove("hidden");
}

function resetSubmitButton() {
  var submitButton = document.getElementById("auth-submit-btn");
  submitButton.disabled = false;
  if (authMode === "login") {
    submitButton.textContent = "Sign In →";
  } else {
    submitButton.textContent = "Create Account →";
  }
}

function submitAuth() {
  var fullName = document.getElementById("inp-name").value.trim();
  var email = document.getElementById("inp-email").value.trim();
  var password = document.getElementById("inp-pass").value;

  var rememberBox = document.getElementById("inp-remember");
  var rememberMe = true;
  if (rememberBox) {
    rememberMe = rememberBox.checked;
  }

  if (email === "" || password === "") {
    showAuthError("Please fill in all fields.");
    return;
  }
  if (password.length < 6) {
    showAuthError("Password must be at least 6 characters.");
    return;
  }

  var submitButton = document.getElementById("auth-submit-btn");
  submitButton.disabled = true;
  if (authMode === "login") {
    submitButton.textContent = "Signing in...";
  } else {
    submitButton.textContent = "Creating account...";
  }

  // ---- Use Supabase if it has been configured ----
  if (isSupabaseConfigured()) {
    handleSupabaseAuth(email, password, fullName, rememberMe);
    return;
  }

  // ---- Otherwise, use simple local storage accounts ----
  handleLocalAuth(email, password, fullName, rememberMe);
}

function handleLocalAuth(email, password, fullName, rememberMe) {
  var storageKey = "apitech_local_users";
  var users = {};

  try {
    var text = localStorage.getItem(storageKey);
    if (text) {
      users = JSON.parse(text);
    }
  } catch (error) {
    users = {};
  }

  if (authMode === "register") {
    if (fullName === "") {
      showAuthError("Please enter your name.");
      resetSubmitButton();
      return;
    }
    if (users[email]) {
      showAuthError("Email already registered. Sign in instead.");
      resetSubmitButton();
      return;
    }

    users[email] = { name: fullName, password: password };
    localStorage.setItem(storageKey, JSON.stringify(users));
    currentUser = { email: email, name: fullName };

  } else {
    var account = users[email];
    if (!account) {
      showAuthError("No account found with that email. Create one first.");
      resetSubmitButton();
      return;
    }
    if (account.password !== password) {
      showAuthError("Incorrect password.");
      resetSubmitButton();
      return;
    }
    currentUser = { email: email, name: account.name };
  }

  if (rememberMe) {
    saveSession({ isLocal: true, email: email, name: currentUser.name });
  } else {
    clearSession();
  }

  resetSubmitButton();
  finishLogin();
}

function handleSupabaseAuth(email, password, fullName, rememberMe) {
  var authPromise;

  if (authMode === "register") {
    if (fullName === "") {
      showAuthError("Please enter your name.");
      resetSubmitButton();
      return;
    }
    authPromise = supabaseSignUp(email, password, fullName);
  } else {
    authPromise = supabaseSignIn(email, password);
  }

  authPromise.then(function (user) {
    currentUser = { email: user.email, name: user.name };
    currentAccessToken = user.accessToken;

    if (rememberMe && user.refreshToken) {
      saveSession({ isLocal: false, refreshToken: user.refreshToken });
    }

    resetSubmitButton();
    finishLogin();

  }).catch(function (error) {
    resetSubmitButton();

    var message = error.message;

    if (message === "CHECK_EMAIL") {
      showAuthError("Account created! Check your email to confirm, then sign in.");
    } else if (message && message.indexOf("Invalid login") !== -1) {
      showAuthError("Incorrect email or password.");
    } else if (message && message.indexOf("already registered") !== -1) {
      showAuthError("Email already registered. Sign in instead.");
    } else if (message && message.indexOf("already exists") !== -1) {
      showAuthError("Email already registered. Sign in instead.");
    } else {
      showAuthError(message || "Something went wrong. Please try again.");
    }
  });
}

// Allow pressing Enter to submit the form
var authInputIds = ["inp-name", "inp-email", "inp-pass"];
var i;
for (i = 0; i < authInputIds.length; i++) {
  var inputElement = document.getElementById(authInputIds[i]);
  if (inputElement) {
    inputElement.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        submitAuth();
      }
    });
  }
}


/* ===========================================================
   PART 8: PIN LOCATION SCREEN (the map)
=========================================================== */

var leafletMap = null;
var leafletMarker = null;
var pinPhase = "idle";  // idle, finding, pinned, manual
var currentPin = null;  // { lat, lon }

function initMap() {
  if (leafletMap !== null) { return; } // map already created

  var L = window.L;
  var map = L.map("leaflet-map", {
    center: [12.88, 121.77],
    zoom: 6,
    zoomControl: true
  });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap",
    maxZoom: 19
  }).addTo(map);

  map.on("click", function (event) {
    placePinAt(event.latlng.lat, event.latlng.lng);
  });

  leafletMap = map;
  setPinPhase("idle");
}

function setPinPhase(phase) {
  pinPhase = phase;

  var idleOverlay = document.getElementById("idle-overlay");
  var findingOverlay = document.getElementById("finding-overlay");
  var manualBanner = document.getElementById("manual-banner");
  var tapHint = document.getElementById("tap-hint");
  var pinBottom = document.getElementById("pin-bottom");
  var mapElement = document.getElementById("leaflet-map");

  if (phase === "idle") {
    idleOverlay.classList.remove("hidden");
  } else {
    idleOverlay.classList.add("hidden");
  }

  if (phase === "finding") {
    findingOverlay.classList.remove("hidden");
  } else {
    findingOverlay.classList.add("hidden");
  }

  if (phase === "manual") {
    manualBanner.classList.add("visible");
  } else {
    manualBanner.classList.remove("visible");
  }

  if (phase === "manual" && currentPin === null) {
    tapHint.classList.remove("hidden");
  } else {
    tapHint.classList.add("hidden");
  }

  if (currentPin === null || phase === "finding") {
    pinBottom.classList.add("hidden");
  } else {
    pinBottom.classList.remove("hidden");
  }

  if (phase === "manual") {
    mapElement.style.cursor = "crosshair";
  } else {
    mapElement.style.cursor = "grab";
  }
}

function requestGPS() {
  setPinPhase("finding");

  if (!navigator.geolocation) {
    setPinPhase("manual");
    return;
  }

  navigator.geolocation.getCurrentPosition(
    function (position) {
      placePinAt(position.coords.latitude, position.coords.longitude);
    },
    function () {
      setPinPhase("manual");
    },
    { enableHighAccuracy: true, timeout: 12000 }
  );
}

function placePinAt(lat, lng) {
  var L = window.L;

  var pinHtml =
    '<div style="position:relative;width:44px;height:54px;">' +
    '<div style="position:absolute;bottom:-4px;left:50%;transform:translateX(-50%);width:18px;height:6px;border-radius:50%;background:rgba(0,0,0,0.35);"></div>' +
    '<div style="width:44px;height:44px;background:linear-gradient(135deg,#FFB800,#FFD966);border:3px solid #060810;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 6px 24px rgba(255,184,0,0.75);display:flex;align-items:center;justify-content:center;">' +
    '<span style="transform:rotate(45deg);font-size:18px;display:block;line-height:1;">🐝</span>' +
    "</div></div>";

  var icon = L.divIcon({
    className: "",
    html: pinHtml,
    iconSize: [44, 54],
    iconAnchor: [22, 54]
  });

  if (leafletMarker !== null) {
    leafletMarker.setLatLng([lat, lng]);
  } else {
    leafletMarker = L.marker([lat, lng], { icon: icon, draggable: true }).addTo(leafletMap);
    leafletMarker.on("dragend", function (event) {
      var newPosition = event.target.getLatLng();
      placePinAt(newPosition.lat, newPosition.lng);
    });
  }

  leafletMap.setView([lat, lng], 16, { animate: true });

  currentPin = {
    lat: Number(lat.toFixed(6)),
    lon: Number(lng.toFixed(6))
  };

  setPinPhase("pinned");

  document.getElementById("pin-addr").textContent = "Getting address...";
  document.getElementById("pin-coords").textContent =
    lat.toFixed(5) + "°N · " + lng.toFixed(5) + "°E · PST (UTC +8)";
  document.getElementById("pin-bottom").classList.remove("hidden");

  // Look up the address name for these coordinates
  var geocodeUrl =
    "https://nominatim.openstreetmap.org/reverse?lat=" + lat +
    "&lon=" + lng + "&format=json";

  fetch(geocodeUrl).then(function (response) {
    return response.json();
  }).then(function (data) {
    var address = data.address || {};
    var parts = [];

    if (address.village) { parts.push(address.village); }
    else if (address.suburb) { parts.push(address.suburb); }
    else if (address.neighbourhood) { parts.push(address.neighbourhood); }
    else if (address.hamlet) { parts.push(address.hamlet); }

    if (address.town) { parts.push(address.town); }
    else if (address.city) { parts.push(address.city); }
    else if (address.municipality) { parts.push(address.municipality); }

    if (address.province) { parts.push(address.province); }
    else if (address.state) { parts.push(address.state); }

    var name = parts.join(", ");
    if (name === "") {
      name = lat.toFixed(5) + ", " + lng.toFixed(5);
    }

    document.getElementById("pin-addr").textContent = name;
    hiveLocationName = name;

  }).catch(function () {
    var fallback = lat.toFixed(5) + ", " + lng.toFixed(5);
    document.getElementById("pin-addr").textContent = fallback;
    hiveLocationName = fallback;
  });
}

function confirmPin() {
  if (currentPin === null) { return; }

  hiveCoordinates = currentPin;

  var confirmButton = document.getElementById("confirm-pin-btn");
  confirmButton.disabled = true;
  confirmButton.textContent = "Loading...";

  document.getElementById("dash-username").textContent = currentUser.name;
  document.getElementById("loc-name").textContent = hiveLocationName;
  document.getElementById("loc-coords-bar").textContent =
    hiveCoordinates.lat.toFixed(5) + "°N · " + hiveCoordinates.lon.toFixed(5) +
    "°E · Philippine Standard Time";
  document.getElementById("tile-map-label").textContent =
    "Your Hive · " + hiveCoordinates.lat.toFixed(4) + "°N, " +
    hiveCoordinates.lon.toFixed(4) + "°E";

  drawTileMap(hiveCoordinates.lat, hiveCoordinates.lon);

  setTimeout(function () {
    confirmButton.disabled = false;
    confirmButton.textContent = "✓ Confirm This Location";
    showScreen("dash");
    loadWeather();
  }, 400);
}

function goRepin() {
  showScreen("pin");
}

function goLogout() {
  clearSession();
  supabaseSignOut(currentAccessToken);

  currentUser = null;
  currentAccessToken = null;
  hiveCoordinates = null;
  hiveLocationName = "";
  currentWeather = null;
  currentAdvisory = null;
  currentPin = null;
  leafletMarker = null;

  if (leafletMap !== null) {
    leafletMap.remove();
    leafletMap = null;
  }

  setPinPhase("idle");

  document.getElementById("inp-name").value = "";
  document.getElementById("inp-email").value = "";
  document.getElementById("inp-pass").value = "";
  document.getElementById("auth-error").classList.add("hidden");

  showScreen("auth");
}


/* ===========================================================
   PART 9: MINI MAP ON THE DASHBOARD (drawn with canvas)
=========================================================== */

function latLonToTileX(lon, zoom) {
  var n = Math.pow(2, zoom);
  return Math.floor((lon + 180) / 360 * n);
}

function latLonToTileY(lat, zoom) {
  var n = Math.pow(2, zoom);
  var latRadians = lat * Math.PI / 180;
  return Math.floor(
    (1 - Math.log(Math.tan(latRadians) + 1 / Math.cos(latRadians)) / Math.PI) / 2 * n
  );
}

function drawTileMap(lat, lon) {
  var ZOOM = 14;
  var TILE_SIZE = 256;

  var n = Math.pow(2, ZOOM);
  var centerTileX = Math.floor((lon + 180) / 360 * n);
  var latRadians = lat * Math.PI / 180;
  var centerTileY = Math.floor(
    (1 - Math.log(Math.tan(latRadians) + 1 / Math.cos(latRadians)) / Math.PI) / 2 * n
  );

  var COLS = 3;
  var ROWS = 2;
  var originTileX = centerTileX - Math.floor(COLS / 2);
  var originTileY = centerTileY - Math.floor(ROWS / 2);

  // Work out exact pixel position of the pin within the tile grid
  var pinPixelX = (lon + 180) / 360 * n * TILE_SIZE - originTileX * TILE_SIZE;
  var pinPixelY =
    (1 - Math.log(Math.tan(latRadians) + 1 / Math.cos(latRadians)) / Math.PI) / 2 * n * TILE_SIZE -
    originTileY * TILE_SIZE;

  var canvas = document.getElementById("tile-canvas");
  var canvasWidth = canvas.offsetWidth || 680;
  var canvasHeight = 160;
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;

  var context = canvas.getContext("2d");
  var offsetX = Math.round(canvasWidth / 2 - pinPixelX);
  var offsetY = Math.round(canvasHeight / 2 - pinPixelY);

  var tilesLoaded = 0;
  var totalTiles = COLS * ROWS;
  var subdomains = ["a", "b", "c"];

  var row, col;
  for (row = 0; row < ROWS; row++) {
    for (col = 0; col < COLS; col++) {
      var tileX = originTileX + col;
      var tileY = originTileY + row;
      var subdomainIndex = (tileX + tileY) % 3;
      var subdomain = subdomains[subdomainIndex];

      var image = new Image();
      image.crossOrigin = "anonymous";

      // Need to capture col/row in a closure for the loop
      (function (drawCol, drawRow) {
        image.onload = function () {
          context.drawImage(
            image,
            offsetX + drawCol * TILE_SIZE,
            offsetY + drawRow * TILE_SIZE,
            TILE_SIZE,
            TILE_SIZE
          );
          tilesLoaded = tilesLoaded + 1;
          if (tilesLoaded === totalTiles) {
            context.fillStyle = "rgba(6,12,30,0.35)";
            context.fillRect(0, 0, canvasWidth, canvasHeight);
          }
        };
        image.onerror = function () {
          tilesLoaded = tilesLoaded + 1;
        };
      })(col, row);

      image.src =
        "https://" + subdomain + ".tile.openstreetmap.org/" +
        ZOOM + "/" + tileX + "/" + tileY + ".png";
    }
  }
}


/* ===========================================================
   PART 10: WEATHER HELPER FUNCTIONS
=========================================================== */

function getSkyInfo(weatherCode) {
  if (weatherCode === 0) { return { label: "Clear Sky", emoji: "☀️" }; }
  if (weatherCode <= 2)  { return { label: "Partly Cloudy", emoji: "⛅" }; }
  if (weatherCode === 3) { return { label: "Overcast", emoji: "☁️" }; }
  if (weatherCode <= 49) { return { label: "Foggy", emoji: "🌫️" }; }
  if (weatherCode <= 57) { return { label: "Drizzle", emoji: "🌦️" }; }
  if (weatherCode <= 67) { return { label: "Rain", emoji: "🌧️" }; }
  if (weatherCode <= 82) { return { label: "Heavy Rain", emoji: "🌧️" }; }
  if (weatherCode <= 99) { return { label: "Thunderstorm", emoji: "⛈️" }; }
  return { label: "Variable", emoji: "🌡️" };
}

function getCompassDirection(degrees) {
  var directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  var index = Math.round(degrees / 45) % 8;
  return directions[index];
}


/* ===========================================================
   PART 11: GET LIVE WEATHER DATA (Open-Meteo - free, no key)
=========================================================== */

function fetchWeather(lat, lon) {
  var url =
    "https://api.open-meteo.com/v1/forecast" +
    "?latitude=" + lat + "&longitude=" + lon +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m," +
    "precipitation,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min," +
    "precipitation_sum,wind_speed_10m_max" +
    "&wind_speed_unit=kmh&timezone=Asia%2FManila&models=best_match";

  return fetch(url).then(function (response) {
    if (!response.ok) {
      throw new Error("Weather API error " + response.status);
    }
    return response.json();
  }).then(function (data) {
    var current = data.current;
    var daily = data.daily;

    var forecastList = [];
    var i;
    var maxDays = 5;
    if (daily.time.length < maxDays) { maxDays = daily.time.length; }

    for (i = 0; i < maxDays; i++) {
      forecastList.push({
        date: daily.time[i],
        max: Math.round(daily.temperature_2m_max[i]),
        min: Math.round(daily.temperature_2m_min[i]),
        rain: Number((daily.precipitation_sum[i] || 0).toFixed(1)),
        wind: Math.round(daily.wind_speed_10m_max[i]),
        code: daily.weather_code[i]
      });
    }

    var weatherData = {
      temp: Math.round(current.temperature_2m),
      feels: Math.round(current.apparent_temperature),
      humidity: Math.round(current.relative_humidity_2m),
      rain: Number((current.precipitation || 0).toFixed(1)),
      wind: Math.round(current.wind_speed_10m),
      dir: current.wind_direction_10m,
      clouds: Math.round(current.cloud_cover),
      code: current.weather_code,
      hour: new Date(current.time).getHours(),
      forecast: forecastList
    };

    return weatherData;
  });
}


/* ===========================================================
   PART 12: AI BEEKEEPER INSIGHTS (via Anthropic API)
=========================================================== */

function fetchInsights(weather, advisory) {
  var promptText =
    "Expert Philippine beekeeper via APITECH by OMG Orchard. " +
    "Location: " + hiveLocationName + ". " +
    "Weather: " + weather.temp + "°C feels " + weather.feels + "°C, " +
    "humidity " + weather.humidity + "%, rain " + weather.rain + "mm, " +
    "wind " + weather.wind + "km/h " + getCompassDirection(weather.dir) + ", " +
    getSkyInfo(weather.code).label + ", " + weather.hour + ":00 PST. " +
    "Advisory: Hive=\"" + advisory.open.status + "\", " +
    "Treat=\"" + advisory.med.status + "\", " +
    "Remove=\"" + advisory.remove.status + "\". " +
    "Give 3 short practical tips: (1) hive right now, (2) medicine timing, " +
    "(3) watch for next 24h. Philippine context. " +
    "Return ONLY a JSON array of 3 strings, no markdown.";

  var requestBody = {
    model: "claude-sonnet-4-6",
    max_tokens: 900,
    messages: [{ role: "user", content: promptText }]
  };

  return fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": window.ANTHROPIC_KEY || "",
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify(requestBody)
  }).then(function (response) {
    return response.json();
  }).then(function (data) {
    var fullText = "";
    var blocks = data.content || [];
    var i;
    for (i = 0; i < blocks.length; i++) {
      if (blocks[i].type === "text") {
        fullText = fullText + blocks[i].text;
      }
    }
    fullText = fullText.replace(/```json|```/g, "").trim();

    try {
      return JSON.parse(fullText);
    } catch (error) {
      return [
        "Monitor frames for swarm cells.",
        "Ensure hive ventilation is adequate.",
        "Record observations in your colony log."
      ];
    }
  });
}


/* ===========================================================
   PART 13: HIVE ADVISORY ENGINE
   Decides: Open hive? Apply medicine? Remove medicine?
=========================================================== */

function buildAdvisory(weather) {
  var temp = weather.temp;
  var wind = weather.wind;
  var rain = weather.rain;
  var humidity = weather.humidity;
  var hour = weather.hour;
  var code = weather.code;

  var isStorm = code >= 95;
  var isRaining = rain > 0;
  var isHeavyRain = rain > 2;
  var isHighWind = wind > 25;
  var isModWind = wind > 15;
  var isHot = temp > 35;
  var isCold = temp < 15;
  var isIdealTemp = temp >= 20 && temp <= 32;
  var isHighHumidity = humidity > 80;
  var isDaytime = hour >= 8 && hour <= 17;
  var isMidday = hour >= 9 && hour <= 15;

  var open = buildOpenAdvisory(temp, wind, rain, humidity, hour,
    isStorm, isRaining, isHeavyRain, isHighWind, isModWind,
    isHot, isCold, isHighHumidity, isDaytime, isMidday);

  var med = buildMedicineAdvisory(temp, wind, rain, humidity,
    isStorm, isRaining, isHeavyRain, isHighWind, isIdealTemp, isHighHumidity);

  var remove = buildRemoveAdvisory(wind, isStorm, isRaining, isHeavyRain, isDaytime);

  var chips = buildConditionChips(temp, wind, rain, humidity, hour,
    isStorm, isRaining, isIdealTemp, isCold, isHighWind, isHighHumidity, isDaytime);

  return {
    open: open,
    med: med,
    remove: remove,
    good: chips.good,
    bad: chips.bad
  };
}

function buildOpenAdvisory(temp, wind, rain, humidity, hour,
  isStorm, isRaining, isHeavyRain, isHighWind, isModWind,
  isHot, isCold, isHighHumidity, isDaytime, isMidday) {

  if (isStorm || isHeavyRain) {
    var stormReason = "Heavy rain " + rain + "mm — hive sealed, bees aggressive";
    if (isStorm) {
      stormReason = "Active thunderstorm — bees highly agitated";
    }
    return {
      status: "DO NOT OPEN",
      color: "#FF4B4B",
      emoji: "🚫",
      title: "Dangerous Conditions",
      reasons: [stormReason, "Opening risks bee loss, injury and hive damage"],
      actions: ["Wait until storm completely passes", "Check hive entrance is clear of water"]
    };
  }

  if (isRaining || isHighWind || isCold || isHot) {
    var reasons = [];
    if (isRaining) { reasons.push("Rain " + rain + "mm — bees confined and defensive"); }
    if (isHighWind) { reasons.push("High wind " + wind + " km/h — bees aggressive"); }
    if (isCold) { reasons.push("Too cold (" + temp + "°C) — bees clustered"); }
    if (isHot) { reasons.push("Too hot (" + temp + "°C) — wax combs may melt"); }

    return {
      status: "DO NOT OPEN",
      color: "#FF4B4B",
      emoji: "🚫",
      title: "Poor Conditions",
      reasons: reasons,
      actions: ["Reschedule to calm sunny morning (9–11 AM)", "Ensure hive is well ventilated"]
    };
  }

  if (!isDaytime) {
    var timeReason = "Bees returning from foraging";
    if (hour < 8) { timeReason = "Bees are still clustering"; }
    return {
      status: "DO NOT OPEN",
      color: "#FF4B4B",
      emoji: "🚫",
      title: "Wrong Time of Day",
      reasons: [hour + ":00 PST — " + timeReason, "Opening outside daylight triggers defensive behaviour"],
      actions: ["Inspect between 9 AM and 3 PM", "Morning (9–11 AM) is ideal in Philippine climate"]
    };
  }

  if (isModWind || isHighHumidity || !isMidday) {
    var careReasons = [];
    if (isModWind) { careReasons.push("Moderate wind " + wind + " km/h"); }
    if (isHighHumidity) { careReasons.push("High humidity " + humidity + "%"); }
    if (!isMidday) { careReasons.push("Early/late in the day — more bees inside"); }

    return {
      status: "OPEN WITH CARE",
      color: "#FF8C00",
      emoji: "⚠️",
      title: "Proceed Carefully",
      reasons: careReasons,
      actions: ["Work slowly with full protective gear", "Limit inspection to 10 minutes", "Use minimal smoke"]
    };
  }

  return {
    status: "SAFE TO OPEN",
    color: "#00C9A7",
    emoji: "✅",
    title: "Ideal Inspection Window",
    reasons: [
      "Temperature " + temp + "°C — bees active and calm",
      "Wind " + wind + " km/h — calm enough to handle frames",
      "No rain — foragers out, fewer bees inside"
    ],
    actions: [
      "Inspect frames, check for queen and brood",
      "Look for swarm cells, disease and honey stores",
      "Best: 9–11 AM when foragers are away"
    ]
  };
}

function buildMedicineAdvisory(temp, wind, rain, humidity,
  isStorm, isRaining, isHeavyRain, isHighWind, isIdealTemp, isHighHumidity) {

  var canTreatIdeal = isIdealTemp && !isRaining && !isHighWind && !isStorm && humidity < 85;
  var canTreatPartial = temp >= 15 && temp <= 35 && !isHeavyRain && !isStorm;

  if (isStorm || isHeavyRain) {
    return {
      status: "DO NOT TREAT",
      color: "#FF4B4B",
      emoji: "🚫",
      title: "Treatment Impossible",
      reasons: ["Storm/heavy rain — medicine washed away immediately", "Hive cannot be safely opened"],
      actions: ["Postpone all treatments until weather clears"]
    };
  }

  if (!canTreatIdeal) {
    if (canTreatPartial) {
      var cautionReasons = [];
      if (isRaining) { cautionReasons.push("Light rain — risk of diluting treatments"); }
      if (isHighWind) { cautionReasons.push("Wind " + wind + " km/h — vapour will disperse"); }
      if (temp > 32) { cautionReasons.push("High temp " + temp + "°C — some medicines degrade"); }

      return {
        status: "PROCEED WITH CAUTION",
        color: "#FF8C00",
        emoji: "⚠️",
        title: "Sub-Optimal Conditions",
        reasons: cautionReasons,
        actions: ["Use solid strips rather than liquids", "Avoid vaporisation in wind", "Record treatment date and monitor"]
      };
    } else {
      var delayReason = "Temp " + temp + "°C — outside safe treatment range";
      if (temp > 35) { delayReason = "Extreme heat " + temp + "°C — degrades medicines"; }
      var delayReasons = [delayReason];
      if (isRaining) { delayReasons.push("Rain washes out all liquid treatments"); }

      return {
        status: "DELAY TREATMENT",
        color: "#FF4B4B",
        emoji: "⏳",
        title: "Conditions Not Suitable",
        reasons: delayReasons,
        actions: ["Wait for 20–32°C, no rain, wind below 15 km/h", "Plan for early morning on a clear day"]
      };
    }
  }

  var coolOrWarmReason = "Warm — Varroa treatments highly effective";
  var coolOrWarmAction = "Apply Varroa strips (Apivar/Apistan) or thymol";
  if (temp < 20) {
    coolOrWarmReason = "Cool — ideal for oxalic acid (low brood)";
    coolOrWarmAction = "Apply oxalic acid dribble or vaporisation";
  }

  return {
    status: "GOOD TO TREAT",
    color: "#00C9A7",
    emoji: "💊",
    title: "Ideal Treatment Conditions",
    reasons: [
      "Temp " + temp + "°C — perfect for absorption",
      "No rain, calm wind — treatments stay in place",
      coolOrWarmReason
    ],
    actions: [
      coolOrWarmAction,
      "Treat late afternoon when foragers are home",
      "Record: medicine, dose, date, colony strength"
    ]
  };
}

function buildRemoveAdvisory(wind, isStorm, isRaining, isHeavyRain, isDaytime) {
  var canRemove = !isRaining && wind < 20 && isDaytime;

  if (isStorm || isHeavyRain) {
    return {
      status: "WAIT TO REMOVE",
      color: "#FF4B4B",
      emoji: "⏳",
      title: "Cannot Remove Safely",
      reasons: ["Dangerous weather — do not open hive"],
      actions: ["Remove strips once storm completely passes"]
    };
  }

  if (!canRemove) {
    var notIdealReasons = [];
    if (isRaining) { notIdealReasons.push("Rain makes bees defensive"); }
    if (!isDaytime) { notIdealReasons.push("Remove strips during daylight hours"); }

    return {
      status: "WAIT TO REMOVE",
      color: "#FF8C00",
      emoji: "⚠️",
      title: "Not Ideal for Removal",
      reasons: notIdealReasons,
      actions: ["Remove between 9 AM and 3 PM on a dry day", "Typical strips last 6–8 weeks"]
    };
  }

  return {
    status: "OK TO REMOVE",
    color: "#00C9A7",
    emoji: "✅",
    title: "Good Conditions for Removal",
    reasons: ["Dry, calm — safe to open and retrieve strips", "Daytime — foragers out, easy frame access"],
    actions: ["Wear gloves — residue can irritate skin", "Do a mite wash after removal", "Record removal date and inspect brood"]
  };
}

function buildConditionChips(temp, wind, rain, humidity, hour,
  isStorm, isRaining, isIdealTemp, isCold, isHighWind, isHighHumidity, isDaytime) {

  var good = [];
  var bad = [];

  if (!isStorm && !isRaining) {
    good.push("No precipitation");
  }
  if (isRaining) {
    bad.push("Rainfall: " + rain + "mm");
  }
  if (isStorm) {
    bad.push("Thunderstorm active");
  }

  if (isIdealTemp) {
    good.push("Temp " + temp + "°C — ideal");
  } else {
    var tempWord = "too hot";
    if (isCold) { tempWord = "too cold"; }
    bad.push("Temp " + temp + "°C — " + tempWord);
  }

  if (!isHighWind) {
    good.push("Wind " + wind + " km/h — calm");
  } else {
    bad.push("High wind " + wind + " km/h");
  }

  if (humidity < 75) {
    good.push("Humidity " + humidity + "% — ok");
  } else {
    var humWord = "elevated";
    if (isHighHumidity) { humWord = "too high"; }
    bad.push("Humidity " + humidity + "% — " + humWord);
  }

  if (isDaytime) {
    good.push("Daytime — bees foraging");
  } else {
    bad.push(hour + ":00 PST — outside window");
  }

  return { good: good, bad: bad };
}


/* ===========================================================
   PART 14: RENDER THE DASHBOARD ON SCREEN
=========================================================== */

function renderDashboard(weather, advisory) {
  var sky = getSkyInfo(weather.code);

  // --- Weather card ---
  document.getElementById("w-emoji").textContent = sky.emoji;
  document.getElementById("w-temp").textContent = weather.temp + "°C";
  document.getElementById("w-label").textContent = sky.label;
  document.getElementById("w-sub").textContent =
    "Feels " + weather.feels + "°C · " + weather.hour + ":00 PST";

  var statsHtml =
    "<span>💧 <strong>" + weather.humidity + "%</strong> humidity</span>" +
    "<span>🌧️ <strong>" + weather.rain + "mm</strong> rain</span>" +
    "<span>🌬️ <strong>" + weather.wind + "km/h " + getCompassDirection(weather.dir) + "</strong></span>" +
    "<span>☁️ <strong>" + weather.clouds + "%</strong> cloud</span>";
  document.getElementById("w-stats").innerHTML = statsHtml;

  // --- Advisory cards ---
  renderAdvisoryCards(advisory);

  // --- Condition chips ---
  renderConditionChips(advisory);

  // --- 5-day forecast ---
  renderForecast(weather.forecast);
}

function renderAdvisoryCards(advisory) {
  var cards = [
    { tag: "HIVE INSPECTION", data: advisory.open },
    { tag: "APPLY MEDICINE/TREATMENT", data: advisory.med },
    { tag: "REMOVE MEDICINE/STRIPS", data: advisory.remove }
  ];

  var html = "";
  var i;
  for (i = 0; i < cards.length; i++) {
    var card = cards[i].data;
    var tag = cards[i].tag;

    var reasonsHtml = "";
    if (card.reasons.length > 0) {
      reasonsHtml = "<p class=\"advisory-section-label\">WHY</p>";
      var r;
      for (r = 0; r < card.reasons.length; r++) {
        reasonsHtml = reasonsHtml +
          "<div class=\"advisory-reason\"><span>›</span><span>" + card.reasons[r] + "</span></div>";
      }
    }

    var actionsHtml = "";
    if (card.actions.length > 0) {
      actionsHtml = "<p class=\"advisory-section-label\">WHAT TO DO</p>";
      var a;
      for (a = 0; a < card.actions.length; a++) {
        actionsHtml = actionsHtml +
          "<div class=\"advisory-action\"><span class=\"arrow\" style=\"color:" + card.color + "\">→</span><span>" +
          card.actions[a] + "</span></div>";
      }
    }

    html = html +
      "<div class=\"advisory-card\" id=\"acard-" + i + "\">" +
      "<div class=\"advisory-header\" onclick=\"toggleAdvisoryCard(" + i + ")\">" +
      "<span class=\"advisory-emoji\">" + card.emoji + "</span>" +
      "<div class=\"advisory-meta\">" +
      "<div class=\"advisory-tag\">" + tag + "</div>" +
      "<div class=\"advisory-status\" style=\"color:" + card.color + "\">" + card.status + "</div>" +
      "<div class=\"advisory-title\">" + card.title + "</div>" +
      "</div>" +
      "<span class=\"advisory-chevron\">▼</span>" +
      "</div>" +
      "<div class=\"advisory-body\" style=\"border-top-color:" + card.color + "22\">" +
      reasonsHtml + actionsHtml +
      "</div>" +
      "</div>";
  }

  document.getElementById("advisory-cards").innerHTML = html;
}

function renderConditionChips(advisory) {
  var html = "";
  var i;

  for (i = 0; i < advisory.good.length; i++) {
    html = html + "<span class=\"chip good\">✓ " + advisory.good[i] + "</span>";
  }
  for (i = 0; i < advisory.bad.length; i++) {
    html = html + "<span class=\"chip bad\">✗ " + advisory.bad[i] + "</span>";
  }

  document.getElementById("chip-row").innerHTML = html;
}

function renderForecast(forecastList) {
  var html = "";
  var i;

  for (i = 0; i < forecastList.length; i++) {
    var day = forecastList[i];
    var date = new Date(day.date);

    var dayLabel;
    if (i === 0) {
      dayLabel = "Today";
    } else {
      dayLabel = date.toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });
    }

    var sky = getSkyInfo(day.code);
    var canOpen = day.rain < 1 && day.wind < 20;
    var canTreat = day.rain < 0.5 && day.wind < 20 && day.max <= 35 && day.min >= 15;

    var openBadgeClass = "warn";
    var openBadgeText = "✗ DON'T OPEN";
    if (canOpen) {
      openBadgeClass = "ok";
      openBadgeText = "✓ OPEN OK";
    }

    var treatBadgeClass = "warn";
    var treatBadgeText = "✗ DELAY TREAT";
    if (canTreat) {
      treatBadgeClass = "ok";
      treatBadgeText = "✓ TREAT OK";
    }

    html = html +
      "<div class=\"forecast-card\">" +
      "<div class=\"forecast-row\">" +
      "<div class=\"forecast-day\">" +
      "<div class=\"day-label\">" + dayLabel + "</div>" +
      "<div class=\"day-date\">" + date.toLocaleDateString("en-PH", { month: "short", day: "numeric" }) + "</div>" +
      "</div>" +
      "<span class=\"forecast-emoji\">" + sky.emoji + "</span>" +
      "<div class=\"forecast-info\">" +
      "<div class=\"sky\">" + sky.label + "</div>" +
      "<div class=\"meta\">🌧️ " + day.rain + "mm · 🌬️ " + day.wind + "km/h · " + day.max + "°/" + day.min + "°C</div>" +
      "</div>" +
      "</div>" +
      "<div class=\"badge-row\">" +
      "<span class=\"badge " + openBadgeClass + "\">" + openBadgeText + "</span>" +
      "<span class=\"badge " + treatBadgeClass + "\">" + treatBadgeText + "</span>" +
      "</div>" +
      "</div>";
  }

  document.getElementById("forecast-cards").innerHTML = html;
}

function toggleAdvisoryCard(index) {
  var card = document.getElementById("acard-" + index);
  card.classList.toggle("open");
}

function renderInsights(tips) {
  var html = "";
  var i;
  for (i = 0; i < tips.length; i++) {
    html = html +
      "<div class=\"insight-item\">" +
      "<div class=\"insight-num\">" + (i + 1) + "</div>" +
      "<div class=\"insight-text\">" + tips[i] + "</div>" +
      "</div>";
  }
  document.getElementById("insights-list").innerHTML = html;
}


/* ===========================================================
   PART 15: LOAD WEATHER (the main function that ties it all)
=========================================================== */

function loadWeather() {
  if (hiveCoordinates === null) { return; }

  document.getElementById("dash-loading").classList.remove("hidden");
  document.getElementById("dash-error").classList.add("hidden");
  document.getElementById("dash-ready").classList.add("hidden");
  document.getElementById("loc-time-label").textContent = "";
  document.getElementById("insights-list").innerHTML =
    "<p style=\"color:var(--dim);font-size:0.82rem;font-style:italic;\">Analysing conditions...</p>";

  fetchWeather(hiveCoordinates.lat, hiveCoordinates.lon).then(function (weather) {
    var advisory = buildAdvisory(weather);
    currentWeather = weather;
    currentAdvisory = advisory;

    renderDashboard(weather, advisory);

    var now = new Date();
    document.getElementById("loc-time-label").textContent =
      now.toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" }) + " PST";

    document.getElementById("dash-loading").classList.add("hidden");
    document.getElementById("dash-ready").classList.remove("hidden");
    document.getElementById("dash-ready").classList.add("fade-in");

    // Load AI insights only if an API key has been configured
    var hasApiKey = window.ANTHROPIC_KEY && window.ANTHROPIC_KEY !== "YOUR_ANTHROPIC_KEY_HERE";

    if (hasApiKey) {
      fetchInsights(weather, advisory).then(function (tips) {
        renderInsights(tips);
      }).catch(function () {
        document.getElementById("insights-list").innerHTML =
          "<p style=\"color:var(--dim);font-size:0.82rem;\">Could not load AI insights. Check your API key in APITECH.html.</p>";
      });
    } else {
      document.getElementById("insights-list").innerHTML =
        "<p style=\"color:var(--dim);font-size:0.82rem;\">Add your Anthropic API key in <strong style=\"color:var(--accent)\">APITECH.html</strong> to enable AI insights.</p>";
    }

  }).catch(function (error) {
    document.getElementById("dash-loading").classList.add("hidden");
    var message = "";
    if (error && error.message) { message = error.message; }
    document.getElementById("dash-error-msg").textContent = message;
    document.getElementById("dash-error").classList.remove("hidden");
  });
}


/* ===========================================================
   PART 16: DASHBOARD TABS (Advisory / 5-Day / Insights)
=========================================================== */

function switchDashTab(tabName) {
  var tabNames = ["advisory", "forecast", "insights"];
  var tabButtons = document.querySelectorAll(".dash-tab");

  var i;
  for (i = 0; i < tabButtons.length; i++) {
    if (tabNames[i] === tabName) {
      tabButtons[i].classList.add("active");
    } else {
      tabButtons[i].classList.remove("active");
    }
  }

  for (i = 0; i < tabNames.length; i++) {
    var panel = document.getElementById("tab-" + tabNames[i]);
    if (tabNames[i] === tabName) {
      panel.classList.add("active");
    } else {
      panel.classList.remove("active");
    }
  }
}

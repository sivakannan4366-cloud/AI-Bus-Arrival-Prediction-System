/*
 * Statewide SmartBus demo tracker. Twenty corridors are routed once each with OSRM;
 * a curved, interpolated route keeps each service moving when routing is unavailable.
 * All displayed locations are simulations, not live GPS feeds.
 */
(function () {
  "use strict";

  const ROUTE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
  const BUS_COUNT_PER_CORRIDOR = 10;
  const POSITION_UPDATE_MS = 140;
  const LIST_UPDATE_MS = 3000;
  const SPEEDS_KMH = [48, 54, 59, 63, 68, 72, 76, 57, 65, 70];
  const ROUTE_CACHE = new Map();
  const CITY_COORDS = Object.create(null);
  const ALIASES = { trichy: "Tiruchirappalli", tiruchirapalli: "Tiruchirappalli" };
  const CITIES = {
    Chennai: [13.0827, 80.2707], Vellore: [12.9165, 79.1325], Krishnagiri: [12.5186, 78.2137],
    Salem: [11.6643, 78.1460], Erode: [11.3410, 77.7172], Tiruppur: [11.1085, 77.3411],
    Coimbatore: [11.0168, 76.9558], Mettupalayam: [11.3000, 76.9400], Ooty: [11.4102, 76.6950],
    Villupuram: [11.9401, 79.4861], Tiruchirappalli: [10.7905, 78.7047], Karur: [10.9601, 78.0766],
    Dindigul: [10.3673, 77.9803], Madurai: [9.9252, 78.1198], Thanjavur: [10.7870, 79.1378],
    Pudukkottai: [10.3833, 78.8001], Ramanathapuram: [9.3639, 78.8395], Rameswaram: [9.2881, 79.3129],
    Tirunelveli: [8.7139, 77.7567], Kanyakumari: [8.0883, 77.5385], Nagercoil: [8.1833, 77.4119],
    Kodaikanal: [10.2381, 77.4892], Pollachi: [10.6583, 77.0086], Palani: [10.4500, 77.5200],
    Tenkasi: [8.9590, 77.3152], Cuddalore: [11.7447, 79.7680], Nagapattinam: [10.7672, 79.8449],
    Sivakasi: [9.4533, 77.7974], Hosur: [12.7409, 77.8253], Dharmapuri: [12.1277, 78.1579],
    Karaikudi: [10.0730, 78.7670], Aruppukottai: [9.5090, 78.0950]
  };

  // Coordinates are in travel order; each corridor makes exactly one OSRM request.
  const CORRIDORS = [
    { code: "NH48-NH544", highway: "NH 48 / NH 544", cities: ["Chennai", "Vellore", "Krishnagiri", "Salem", "Erode", "Tiruppur", "Coimbatore"] },
    { code: "NH32-NH38-MDU", highway: "NH 32 / NH 38", cities: ["Chennai", "Villupuram", "Tiruchirappalli", "Dindigul", "Madurai"] },
    { code: "CHN-TVL", highway: "NH 32 / NH 38", cities: ["Chennai", "Villupuram", "Tiruchirappalli", "Madurai", "Tirunelveli"] },
    { code: "CHN-KKI", highway: "NH 32 / NH 44", cities: ["Chennai", "Villupuram", "Tiruchirappalli", "Madurai", "Tirunelveli", "Nagercoil", "Kanyakumari"] },
    { code: "CHN-RMM", highway: "NH 32 / NH 87", cities: ["Chennai", "Villupuram", "Tiruchirappalli", "Pudukkottai", "Ramanathapuram", "Rameswaram"] },
    { code: "CHN-OOT", highway: "NH 48 / NH 544 / NH 181", cities: ["Chennai", "Vellore", "Salem", "Erode", "Coimbatore", "Mettupalayam", "Ooty"] },
    { code: "CHN-KOD", highway: "NH 32 / NH 38", cities: ["Chennai", "Villupuram", "Tiruchirappalli", "Dindigul", "Kodaikanal"] },
    { code: "CBE-MDU", highway: "NH 83", cities: ["Coimbatore", "Tiruppur", "Erode", "Karur", "Dindigul", "Madurai"] },
    { code: "CBE-OOT", highway: "NH 181", cities: ["Coimbatore", "Mettupalayam", "Ooty"] },
    { code: "CBE-KKI", highway: "NH 83 / NH 44", cities: ["Coimbatore", "Pollachi", "Palani", "Madurai", "Tirunelveli", "Nagercoil", "Kanyakumari"] },
    { code: "SLM-TVL", highway: "NH 44", cities: ["Salem", "Karur", "Dindigul", "Madurai", "Tirunelveli"] },
    { code: "TRY-RMM", highway: "NH 36 / NH 87", cities: ["Tiruchirappalli", "Pudukkottai", "Karaikudi", "Ramanathapuram", "Rameswaram"] },
    { code: "MDU-KKI", highway: "NH 44", cities: ["Madurai", "Tirunelveli", "Nagercoil", "Kanyakumari"] },
    { code: "MDU-KOD", highway: "NH 183", cities: ["Madurai", "Dindigul", "Kodaikanal"] },
    { code: "TVL-KKI", highway: "NH 44", cities: ["Tirunelveli", "Nagercoil", "Kanyakumari"] },
    { code: "TVL-RMM", highway: "NH 87", cities: ["Tirunelveli", "Madurai", "Aruppukottai", "Ramanathapuram", "Rameswaram"] },
    { code: "ERD-CBE", highway: "NH 544", cities: ["Erode", "Tiruppur", "Coimbatore"] },
    { code: "VLR-SLM", highway: "NH 48", cities: ["Vellore", "Krishnagiri", "Dharmapuri", "Salem"] },
    { code: "TRY-TVL", highway: "NH 38", cities: ["Tiruchirappalli", "Dindigul", "Madurai", "Tirunelveli"] },
    { code: "CHN-SLM", highway: "NH 48", cities: ["Chennai", "Vellore", "Krishnagiri", "Dharmapuri", "Salem"] }
  ];

  const OPERATORS = [
    { name: "SETC", color: "#2563eb" }, { name: "TNSTC", color: "#059669" },
    { name: "KPN Travels", color: "#7c3aed" }, { name: "Parveen Travels", color: "#dc2626" },
    { name: "SRM Transports", color: "#ea580c" }, { name: "ABT Express", color: "#0891b2" },
    { name: "Rathimeena", color: "#be123c" }, { name: "TNSTC SETC", color: "#4f46e5" }
  ];
  const RTO_CODES = ["01", "02", "03", "04", "05", "06", "07", "09", "10", "11", "12", "13", "14", "16", "18", "20", "21", "22", "25", "27", "28", "30", "31", "32", "33", "34", "36", "37", "38", "39", "40", "41", "42", "43", "45", "46", "49", "50", "51", "52", "54", "55", "56", "57", "58", "59", "60", "63", "64", "65", "66", "67", "68", "69", "70", "72", "73", "74", "75", "76", "77", "78", "79", "81", "82", "83", "84", "85", "86", "87", "88"];
  const SERIES = "ABCDEFGHJKLMNPRSTUVWXYZ";

  let routeMap = null;
  let routeOverlays = [];
  let routeBusMarkers = new Map();
  let busInfoWindow = null;
  let routeBusStates = [];
  let corridorRoutes = new Map();
  let selectedCorridor = null;
  let routeSequence = 0;
  let animationFrame = null;
  let lastFrameTime = 0;
  let lastListRenderTime = 0;
  let selectedBusId = null;
  let savedRoutePromise = null;

  const fromSelect = document.getElementById("mapRouteFrom");
  const toSelect = document.getElementById("mapRouteTo");
  const routeButton = document.getElementById("showMapRoute");
  const routeStatus = document.getElementById("mapRouteStatus");
  const busSearch = document.getElementById("mapBusSearch");
  const busList = document.getElementById("busStatusList");
  const detailCard = document.getElementById("mapDetailCard");
  const mapElement = document.getElementById("map");

  function normalizeCity(city) {
    const clean = String(city || "").trim().replace(/\s+/g, " ");
    if (!clean) return "";
    const lower = clean.toLocaleLowerCase("en-IN");
    if (ALIASES[lower]) return ALIASES[lower];
    return Object.keys(CITY_COORDS).find((name) => name.toLocaleLowerCase("en-IN") === lower) || clean;
  }

  function cityKey(city) { return normalizeCity(city).toLocaleLowerCase("en-IN"); }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function setRouteStatus(message, type) {
    if (!routeStatus) return;
    routeStatus.textContent = message;
    routeStatus.classList.remove("error", "success");
    if (type) routeStatus.classList.add(type);
  }

  function seedCoordinates() {
    Object.keys(CITIES).forEach((city) => { CITY_COORDS[city] = { lat: CITIES[city][0], lng: CITIES[city][1] }; });
  }

  function loadSavedRoutes() {
    if (!savedRoutePromise) {
      savedRoutePromise = fetch("/api/routes", { headers: { Accept: "application/json" } })
        .then((response) => response.ok ? response.json() : [])
        .then((data) => Array.isArray(data) ? data : [])
        .catch(() => []);
    }
    return savedRoutePromise;
  }

  function fillRouteSelectors() {
    const cities = [...new Set(CORRIDORS.flatMap((corridor) => corridor.cities))].sort((a, b) => a.localeCompare(b, "en"));
    const oldFrom = fromSelect.value;
    const oldTo = toSelect.value;
    const options = `<option value="">From city</option>${cities.map((city) => `<option value="${escapeHtml(city)}">${escapeHtml(city)}</option>`).join("")}`;
    fromSelect.innerHTML = options;
    toSelect.innerHTML = options.replace("From city", "To city");
    fromSelect.value = cities.includes(oldFrom) ? oldFrom : "Chennai";
    toSelect.value = cities.includes(oldTo) ? oldTo : "Coimbatore";
  }

  function routeCacheKey(corridor) { return `tn:${corridor.code}`; }

  function greatCircleKm(a, b) {
    const rad = (degrees) => degrees * Math.PI / 180;
    const dLat = rad(b[0] - a[0]);
    const dLng = rad(b[1] - a[1]);
    const lat1 = rad(a[0]);
    const lat2 = rad(b[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function prepareRouteGeometry(route) {
    const cumulativeKm = [0];
    for (let i = 1; i < route.points.length; i += 1) {
      cumulativeKm.push(cumulativeKm[i - 1] + greatCircleKm(route.points[i - 1], route.points[i]));
    }
    route.cumulativeKm = cumulativeKm;
    route.geometryLengthKm = cumulativeKm[cumulativeKm.length - 1];
    return route;
  }

  function smoothFallback(corridor, reason) {
    const anchors = corridor.cities.map((city) => CITIES[city]);
    const points = [];
    // Catmull-Rom samples round the turns between city waypoints for a smooth demo path.
    for (let i = 0; i < anchors.length - 1; i += 1) {
      const p0 = anchors[Math.max(0, i - 1)];
      const p1 = anchors[i];
      const p2 = anchors[i + 1];
      const p3 = anchors[Math.min(anchors.length - 1, i + 2)];
      const samples = 18;
      for (let step = i === 0 ? 0 : 1; step <= samples; step += 1) {
        const t = step / samples;
        const t2 = t * t;
        const t3 = t2 * t;
        const interpolate = (axis) => 0.5 * ((2 * p1[axis]) + (-p0[axis] + p2[axis]) * t +
          (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t2 +
          (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * t3);
        points.push([interpolate(0), interpolate(1)]);
      }
    }
    const route = { points, distanceKm: 0, durationMin: 0, fallback: true, fallbackReason: reason };
    prepareRouteGeometry(route);
    route.distanceKm = route.geometryLengthKm;
    route.durationMin = route.distanceKm / 52 * 60;
    return route;
  }

  async function getCorridorGeometry(corridor) {
    const key = routeCacheKey(corridor);
    const cached = ROUTE_CACHE.get(key);
    if (cached && Date.now() - cached.savedAt < ROUTE_CACHE_TTL_MS) return cached.route;
    const coordinates = corridor.cities.map((city) => {
      const point = CITIES[city];
      return `${point[1]},${point[0]}`;
    }).join(";");
    let timer = null;
    try {
      const controller = new AbortController();
      timer = setTimeout(() => controller.abort(), 12000);
      const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`, {
        signal: controller.signal, headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`OSRM HTTP ${response.status}`);
      const payload = await response.json();
      const route = payload && payload.code === "Ok" && payload.routes && payload.routes[0];
      const coords = route && route.geometry && route.geometry.coordinates;
      if (!coords || coords.length < 2) throw new Error("OSRM returned no road geometry");
      const points = coords.map((point) => [Number(point[1]), Number(point[0])]).filter((point) => point.every(Number.isFinite));
      if (points.length < 2) throw new Error("OSRM geometry was invalid");
      const result = prepareRouteGeometry({ points, distanceKm: Number(route.distance) / 1000, durationMin: Number(route.duration) / 60, fallback: false });
      if (!Number.isFinite(result.geometryLengthKm) || result.geometryLengthKm <= 0) throw new Error("OSRM geometry had no length");
      ROUTE_CACHE.set(key, { savedAt: Date.now(), route: result });
      return result;
    } catch (error) {
      const fallback = smoothFallback(corridor, error && error.message ? error.message : "OSRM unavailable");
      ROUTE_CACHE.set(key, { savedAt: Date.now(), route: fallback });
      return fallback;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async function loadCorridorGeometries() {
    const results = new Array(CORRIDORS.length);
    let nextIndex = 0;
    async function worker() {
      while (nextIndex < CORRIDORS.length) {
        const index = nextIndex++;
        results[index] = await getCorridorGeometry(CORRIDORS[index]);
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
    CORRIDORS.forEach((corridor, index) => corridorRoutes.set(corridor.code, results[index]));
    return results;
  }

  function findSegment(distances, distance) {
    let low = 0;
    let high = distances.length - 1;
    while (low < high - 1) {
      const middle = Math.floor((low + high) / 2);
      if (distances[middle] <= distance) low = middle;
      else high = middle;
    }
    return Math.min(low, distances.length - 2);
  }

  function pointAtDistance(route, distanceKm) {
    const distances = route.cumulativeKm;
    const distance = Math.max(0, Math.min(distanceKm, route.geometryLengthKm));
    const index = findSegment(distances, distance);
    const startKm = distances[index];
    const segmentKm = distances[index + 1] - startKm || 1;
    const fraction = (distance - startKm) / segmentKm;
    const start = route.points[index];
    const end = route.points[index + 1];
    return [start[0] + (end[0] - start[0]) * fraction, start[1] + (end[1] - start[1]) * fraction];
  }

  function bearingDegrees(a, b) {
    const rad = (degrees) => degrees * Math.PI / 180;
    const lat1 = rad(a[0]);
    const lat2 = rad(b[0]);
    const dLng = rad(b[1] - a[1]);
    return (Math.atan2(Math.sin(dLng) * Math.cos(lat2), Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)) * 180 / Math.PI + 360) % 360;
  }

  function busAtDistance(busState) {
    const route = busState.route;
    const distance = Math.max(0, Math.min(busState.distanceKm, route.geometryLengthKm));
    const index = findSegment(route.cumulativeKm, distance);
    const point = pointAtDistance(route, distance);
    return { point, bearing: bearingDegrees(point, route.points[index + 1] || point) };
  }

  function currentCityLabel(point, route) {
    let closest = null;
    let closestKm = Infinity;
    route.corridor.cities.forEach((city) => {
      if (cityKey(city) === cityKey(route.from) || cityKey(city) === cityKey(route.to)) return;
      const cityPoint = CITIES[city];
      const distance = greatCircleKm(point, cityPoint);
      if (distance < closestKm) { closest = city; closestKm = distance; }
    });
    return closest && closestKm < 18 ? `Near ${closest}` : "En route";
  }

  function registrationFor(index) {
    const seriesIndex = Math.floor(index / 999) % (SERIES.length * SERIES.length);
    const letters = SERIES[Math.floor(seriesIndex / SERIES.length)] + SERIES[seriesIndex % SERIES.length];
    return `TN ${RTO_CODES[index % RTO_CODES.length]} ${letters} ${String(1001 + (index % 8999)).padStart(4, "0")}`;
  }

  function makeBusRoster(route, routeIndex, indexInState) {
    const operator = OPERATORS[indexInState % OPERATORS.length];
    const registration = registrationFor(indexInState);
    return {
      id: registration,
      registration,
      name: `${operator.name} · ${registration}`,
      operatorName: operator.name,
      color: operator.color,
      simulated: true,
      source: "Tamil Nadu corridor simulation",
      speedKmh: SPEEDS_KMH[indexInState % SPEEDS_KMH.length],
      route,
      routeIndex,
      direction: "forward",
      distanceKm: route.geometryLengthKm * ((indexInState % (BUS_COUNT_PER_CORRIDOR / 2) + 0.5) / (BUS_COUNT_PER_CORRIDOR / 2))
    };
  }

  function createBusStates(routes) {
    const states = [];
    CORRIDORS.forEach((corridor, routeIndex) => {
      const baseRoute = routes[routeIndex];
      baseRoute.corridor = corridor;
      const reverseRoute = prepareRouteGeometry({
        points: baseRoute.points.slice().reverse(), distanceKm: baseRoute.distanceKm,
        durationMin: baseRoute.durationMin, fallback: baseRoute.fallback, corridor
      });
      for (let busIndex = 0; busIndex < BUS_COUNT_PER_CORRIDOR; busIndex += 1) {
        const directionIndex = busIndex < 5 ? busIndex : busIndex - 5;
        const route = busIndex < 5 ? baseRoute : reverseRoute;
        const globalIndex = routeIndex * BUS_COUNT_PER_CORRIDOR + busIndex;
        const busState = makeBusRoster(route, routeIndex, globalIndex);
        busState.direction = busIndex < 5 ? "forward" : "reverse";
        busState.distanceKm = route.geometryLengthKm * ((directionIndex + 0.5) / 5);
        states.push(busState);
      }
    });
    return states;
  }

  function clearOverlays() {
    routeOverlays.forEach((overlay) => overlay.setMap(null));
    routeOverlays = [];
    routeBusMarkers.forEach((marker) => marker.setMap(null));
    routeBusMarkers.clear();
  }

  function drawCorridors(routes) {
    clearOverlays();
    const shownCities = new Set();
    routes.forEach((route, index) => {
      const corridor = CORRIDORS[index];
      const polyline = new window.google.maps.Polyline({
        map: routeMap,
        path: route.points.map((point) => ({ lat: point[0], lng: point[1] })),
        geodesic: false,
        strokeColor: route.fallback ? "#94a3b8" : (index % 2 ? "#0ea5e9" : "#2563eb"),
        strokeOpacity: route.fallback ? 0.44 : 0.64,
        strokeWeight: 3
      });
      routeOverlays.push(polyline);
      corridor.cities.forEach((city, cityIndex) => {
        if (shownCities.has(city)) return;
        shownCities.add(city);
        const coordinate = CITIES[city];
        const marker = new window.google.maps.Marker({
          map: routeMap,
          position: { lat: coordinate[0], lng: coordinate[1] },
          title: `${city} · Tamil Nadu`,
          label: { text: city, color: "#334155", fontSize: "9px", fontWeight: "600" },
          icon: {
            path: window.google.maps.SymbolPath.CIRCLE,
            scale: cityIndex === 0 || cityIndex === corridor.cities.length - 1 ? 5 : 3,
            fillColor: "#ffffff", fillOpacity: 1, strokeColor: "#475569", strokeWeight: 1.5
          },
          optimized: true
        });
        routeOverlays.push(marker);
      });
    });
  }

  function markerIcon(busState) {
    return {
      path: window.google.maps.SymbolPath.CIRCLE,
      scale: 6,
      fillColor: busState.color,
      fillOpacity: 0.98,
      strokeColor: "#ffffff",
      strokeWeight: 1.4
    };
  }

  function popupMarkup(busState) {
    const route = busState.route;
    const position = busAtDistance(busState);
    const location = currentCityLabel(position.point, route);
    const eta = Math.ceil(Math.max(0, route.geometryLengthKm - busState.distanceKm) / busState.speedKmh * 60);
    return `<div class="map-popup-title">🚌 ${escapeHtml(busState.operatorName)}</div><div><b>${escapeHtml(busState.registration)}</b></div><div>📍 ${escapeHtml(location)}</div><div>${escapeHtml(route.from)} → ${escapeHtml(route.to)}</div><div class="map-popup-status">DEMO / SIMULATED · ${escapeHtml(busState.direction.toUpperCase())}</div><div class="map-popup-eta">Approx. demo ETA: ${eta} min</div><div>Simulated speed: ${busState.speedKmh} km/h</div>`;
  }

  function updateBusMarker(busState) {
    const marker = routeBusMarkers.get(busState.id);
    if (!marker) return;
    const position = busAtDistance(busState).point;
    marker.setPosition({ lat: position[0], lng: position[1] });
    if (selectedBusId === busState.id && busInfoWindow) busInfoWindow.setContent(popupMarkup(busState));
  }

  function animateBuses(timestamp) {
    animationFrame = null;
    if (!routeBusStates.length) return;
    if (lastFrameTime && timestamp - lastFrameTime < POSITION_UPDATE_MS) {
      animationFrame = requestAnimationFrame(animateBuses);
      return;
    }
    const elapsedSeconds = lastFrameTime ? Math.min((timestamp - lastFrameTime) / 1000, 0.5) : 0;
    lastFrameTime = timestamp;
    routeBusStates.forEach((busState) => {
      const length = busState.route.geometryLengthKm;
      busState.distanceKm = (busState.distanceKm + busState.speedKmh * elapsedSeconds / 3600) % length;
      updateBusMarker(busState);
    });
    if (timestamp - lastListRenderTime >= LIST_UPDATE_MS) {
      renderRouteBusList();
      const selected = routeBusStates.find((bus) => bus.id === selectedBusId);
      if (selected) renderSelectedBus(selected);
      lastListRenderTime = timestamp;
    }
    animationFrame = requestAnimationFrame(animateBuses);
  }

  function stopAnimation() {
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    lastFrameTime = 0;
  }

  function startAnimation() {
    if (animationFrame !== null || !routeBusStates.length) return;
    lastFrameTime = 0;
    animationFrame = requestAnimationFrame(animateBuses);
  }

  function renderRouteBusList(query) {
    if (!busList || !routeBusStates.length) return;
    const q = String(query == null ? (busSearch ? busSearch.value : "") : query).trim().toLocaleLowerCase("en-IN");
    const rows = routeBusStates.filter((bus) => {
      const corridor = CORRIDORS[bus.routeIndex];
      const haystack = `${bus.id} ${bus.name} ${corridor.cities.join(" ")} ${corridor.highway}`.toLocaleLowerCase("en-IN");
      return !q || haystack.includes(q);
    });
    if (!rows.length) {
      busList.innerHTML = '<div class="live-empty">🔎 No buses match that search.</div>';
      return;
    }
    busList.innerHTML = rows.map((bus) => {
      const corridor = CORRIDORS[bus.routeIndex];
      const location = currentCityLabel(busAtDistance(bus).point, bus.route);
      const eta = Math.ceil(Math.max(0, bus.route.geometryLengthKm - bus.distanceKm) / bus.speedKmh * 60);
      return `<button type="button" class="map-bus-item${selectedBusId === bus.id ? " selected" : ""}" data-map-bus="${escapeHtml(bus.id)}"><span class="map-bus-icon">🚌</span><span><span class="map-bus-name-wrap"><span class="map-bus-name">${escapeHtml(bus.operatorName)}</span><span class="map-demo-label">SIMULATED</span></span><span class="map-bus-location">${escapeHtml(bus.registration)} · 📍 ${escapeHtml(location)}</span><span class="map-bus-location">${escapeHtml(corridor.cities[0])} → ${escapeHtml(corridor.cities[corridor.cities.length - 1])} · ${escapeHtml(corridor.highway)} · ${bus.speedKmh} km/h</span></span><span class="map-bus-right"><span class="map-bus-status detail-running">● En route</span><span class="map-bus-eta">~${eta} min</span></span></button>`;
    }).join("");
    busList.querySelectorAll("[data-map-bus]").forEach((button) => button.addEventListener("click", () => selectBus(button.dataset.mapBus)));
  }

  function updateCounts(busCount) {
    const running = document.getElementById("mapRunningCount");
    const route = document.getElementById("mapStoppedCount");
    const count = document.getElementById("mapBusListCount");
    if (running) running.textContent = String(busCount);
    if (route) route.textContent = `${CORRIDORS.length} corridors`;
    if (count) count.textContent = `${busCount} simulated buses`;
  }

  function renderSelectedBus(busState) {
    if (!detailCard || !busState) return;
    const route = busState.route;
    const current = busAtDistance(busState);
    const corridor = CORRIDORS[busState.routeIndex];
    const eta = Math.ceil(Math.max(0, route.geometryLengthKm - busState.distanceKm) / busState.speedKmh * 60);
    detailCard.innerHTML = `<div class="bus-detail-head"><div class="bus-detail-id"><div class="detail-bus-icon">🚌</div><div><div class="detail-bus-id">${escapeHtml(busState.operatorName)}</div><div class="detail-route">${escapeHtml(busState.registration)} · ${escapeHtml(corridor.cities[0])} → ${escapeHtml(corridor.cities[corridor.cities.length - 1])}</div></div></div><span class="map-demo-label">SIMULATED</span></div><div class="detail-grid"><div class="detail-item"><small>Current simulated location</small><b>${escapeHtml(currentCityLabel(current.point, route))}</b></div><div class="detail-item"><small>Route direction</small><b>${escapeHtml(busState.direction)}</b></div><div class="detail-item"><small>Road distance</small><b>${route.distanceKm.toFixed(1)} km</b></div><div class="detail-item"><small>Simulated speed</small><b>${busState.speedKmh} km/h</b></div><div class="detail-item"><small>Coordinates</small><b>${current.point[0].toFixed(4)}, ${current.point[1].toFixed(4)}</b></div><div class="detail-item"><small>Route source</small><b>${route.fallback ? "Smooth interpolated fallback" : "OSRM road geometry"}</b></div></div><div class="detail-eta"><small>SIMULATED ETA · NOT LIVE GPS</small><b>${eta} min</b></div><p style="margin-top:10px;color:#64748b;font-size:10px;line-height:1.5">Bus marker follows its corridor route. GPS positions are simulated.</p>`;
  }

  function selectBus(id) {
    const busState = routeBusStates.find((bus) => bus.id === id);
    const marker = routeBusMarkers.get(id);
    if (!busState || !marker || !routeMap) return;
    selectedBusId = id;
    const current = busAtDistance(busState).point;
    routeMap.panTo({ lat: current[0], lng: current[1] });
    if (busInfoWindow) {
      busInfoWindow.setContent(popupMarkup(busState));
      busInfoWindow.open({ map: routeMap, anchor: marker });
    }
    renderSelectedBus(busState);
    renderRouteBusList();
  }

  function routeForSelection(from, to) {
    const direct = CORRIDORS.find((corridor) => cityKey(corridor.cities[0]) === cityKey(from) && cityKey(corridor.cities[corridor.cities.length - 1]) === cityKey(to));
    if (direct) return direct;
    const reverse = CORRIDORS.find((corridor) => cityKey(corridor.cities[0]) === cityKey(to) && cityKey(corridor.cities[corridor.cities.length - 1]) === cityKey(from));
    if (reverse) return reverse;
    return CORRIDORS.find((corridor) => corridor.cities.some((city) => cityKey(city) === cityKey(from)) && corridor.cities.some((city) => cityKey(city) === cityKey(to)));
  }

  function focusCorridor(corridor) {
    const route = corridorRoutes.get(corridor.code);
    if (!route || !routeMap) return;
    selectedCorridor = corridor;
    const bounds = new window.google.maps.LatLngBounds();
    route.points.forEach((point) => bounds.extend({ lat: point[0], lng: point[1] }));
    routeMap.fitBounds(bounds, 32);
  }

  function showRouteForSelectedCities() {
    if (!fromSelect || !toSelect || !routeButton) return;
    const from = fromSelect.value;
    const to = toSelect.value;
    if (!from || !to || cityKey(from) === cityKey(to)) {
      setRouteStatus("Choose two different cities covered by a Tamil Nadu corridor.", "error");
      return;
    }
    const corridor = routeForSelection(from, to);
    if (!corridor) {
      setRouteStatus(`No preloaded corridor connects ${from} and ${to}. All 200 buses remain visible.`, "error");
      return;
    }
    focusCorridor(corridor);
    const state = routeBusStates.find((bus) => bus.routeIndex === CORRIDORS.indexOf(corridor));
    if (state) selectBus(state.id);
    setRouteStatus(`200 simulated buses across 20 Tamil Nadu corridors · focused ${corridor.cities[0]} → ${corridor.cities[corridor.cities.length - 1]} · ${corridor.highway}.`, "success");
  }

  function resetMapView() {
    if (busSearch) busSearch.value = "";
    selectedCorridor = null;
    selectedBusId = null;
    routeMap.setCenter({ lat: 10.8505, lng: 78.6921 });
    routeMap.setZoom(7);
    renderRouteBusList("");
  }

  async function initializeStatewideTracker() {
    seedCoordinates();
    fillRouteSelectors();
    if (routeButton) routeButton.addEventListener("click", showRouteForSelectedCities);
    if (busSearch) busSearch.addEventListener("input", () => renderRouteBusList(busSearch.value));
    setRouteStatus("Loading 20 Tamil Nadu corridors and preparing 200 simulated buses…", "");
    if (routeButton) { routeButton.disabled = true; routeButton.textContent = "Loading corridors…"; }
    try {
      const routes = await loadCorridorGeometries();
      if (!routeMap) return;
      drawCorridors(routes);
      routeBusStates = createBusStates(routes);
      routeBusStates.forEach((busState) => {
        const point = busAtDistance(busState).point;
        const marker = new window.google.maps.Marker({
          map: routeMap,
          position: { lat: point[0], lng: point[1] },
          icon: markerIcon(busState),
          title: `${busState.operatorName} · ${busState.registration} · simulated`,
          optimized: true,
          clickable: true,
          zIndex: 10
        });
        marker.addListener("click", () => selectBus(busState.id));
        routeBusMarkers.set(busState.id, marker);
      });
      updateCounts(routeBusStates.length);
      renderRouteBusList("");
      if (routeBusStates.length) renderSelectedBus(routeBusStates[0]);
      const osrmCount = routes.filter((route) => !route.fallback).length;
      const fallbackCount = routes.length - osrmCount;
      const fallbackText = fallbackCount ? ` · ${fallbackCount} smooth fallback routes` : "";
      setRouteStatus(`200 simulated buses across 20 Tamil Nadu corridors · ${osrmCount} OSRM road routes${fallbackText}.`, "success");
      startAnimation();
    } catch (error) {
      setRouteStatus("Could not initialize statewide bus tracking. Please reload the map.", "error");
    } finally {
      if (routeButton) { routeButton.disabled = false; routeButton.textContent = "Show route buses"; }
    }
  }

  function initializeGoogleRouteMap() {
    if (!mapElement || routeMap) return;
    if (!window.google || !window.google.maps) {
      mapElement.innerHTML = '<div class="map-route-fail">Google Maps could not load. Check your API key, Maps JavaScript API access, and internet connection.</div>';
      setRouteStatus("Google Maps unavailable. Check the API key and Maps JavaScript API settings.", "error");
      return;
    }
    routeMap = new window.google.maps.Map(mapElement, {
      center: { lat: 10.8505, lng: 78.6921 },
      zoom: 7,
      maxZoom: 19,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true,
      clickableIcons: false,
      gestureHandling: "greedy"
    });
    busInfoWindow = new window.google.maps.InfoWindow();
    window.smartBusMap = routeMap;
    initializeStatewideTracker();
  }

  function loadGoogleMaps() {
    if (!mapElement) return;
    const key = String(window.GOOGLE_MAPS_API_KEY || "").trim();
    if (!key) {
      mapElement.innerHTML = '<div class="map-route-fail">Google Maps API key is missing. Set GOOGLE_MAPS_API_KEY in .env and restart Flask.</div>';
      setRouteStatus("Google Maps API key is missing. Add it to .env and restart the app.", "error");
      return;
    }
    window.gm_authFailure = () => {
      mapElement.innerHTML = '<div class="map-route-fail">Google Maps rejected the API key. Check its referrer restrictions, API access, and billing setup.</div>';
      setRouteStatus("Google Maps rejected the API key. Check key restrictions and Google Cloud setup.", "error");
    };
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=initBusMap&v=weekly`;
    script.onerror = () => {
      mapElement.innerHTML = '<div class="map-route-fail">Google Maps could not load. Check your API key restrictions and internet connection.</div>';
      setRouteStatus("Google Maps API failed to load. Check key restrictions and Maps JavaScript API access.", "error");
    };
    document.head.appendChild(script);
  }

  function focusSelectedBus() {
    if (selectedBusId) selectBus(selectedBusId);
    else if (selectedCorridor) focusCorridor(selectedCorridor);
    else if (routeMap) {
      routeMap.setCenter({ lat: 10.8505, lng: 78.6921 });
      routeMap.setZoom(7);
    }
  }

  window.initBusMap = initializeGoogleRouteMap;
  window.filterMapBuses = (query) => renderRouteBusList(query);
  window.resetMapView = resetMapView;
  window.selectMapBusByNumber = selectBus;
  window.focusSelectedBus = focusSelectedBus;
  window.showRouteForSelectedCities = showRouteForSelectedCities;
  window.initializeGoogleRouteMap = initializeGoogleRouteMap;
  window.destroySmartBusMapAnimation = stopAnimation;
  window.resumeSmartBusMapAnimation = startAnimation;

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopAnimation();
    else startAnimation();
  });
  window.addEventListener("pagehide", stopAnimation);
  window.addEventListener("pageshow", startAnimation);

  loadGoogleMaps();
})();

/* Node-only smoke test for static/js/map-tracker.js; no npm packages required. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const elements = Object.create(null);
const listeners = Object.create(null);
const scheduledFrames = new Map();
const routingRequests = [];
let nextFrameId = 1;
let routingFails = false;
let routeLayerClears = 0;
let visibleRoadLines = 0;
let markerCount = 0;

function element(id) {
  if (!elements[id]) elements[id] = {
    id, value: "", innerHTML: "", textContent: "", disabled: false, handlers: Object.create(null),
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, callback) { this.handlers[type] = callback; },
    querySelectorAll() { return []; }
  };
  return elements[id];
}

const document = {
  hidden: false,
  getElementById: element,
  addEventListener(type, callback) { listeners[`document:${type}`] = callback; },
  createElement() { return {}; },
  head: { appendChild() { context.window.initBusMap(); } }
};

const fakeMap = { fitBounds() {}, panTo() {} };
class FakeMarker {
  constructor(options = {}) { this.options = options; this.kind = "marker"; markerCount += 1; }
  setMap(map) { this.map = map; }
  setPosition(position) { this.position = position; }
  setIcon(icon) { this.icon = icon; }
  addListener() {}
}
class FakePolyline {
  constructor(options = {}) { this.options = options; this.kind = "road-line"; visibleRoadLines += 1; }
  setMap(map) { if (!map && this.kind === "road-line") { visibleRoadLines -= 1; routeLayerClears += 1; } }
}
class FakeBounds {
  constructor() { this.points = []; }
  extend(point) { this.points.push(point); }
}
class FakeInfoWindow {
  setContent() {}
  open() {}
}
const google = { maps: {
  Map: class { constructor() { return fakeMap; } }, Marker: FakeMarker, Polyline: FakePolyline,
  LatLngBounds: FakeBounds, InfoWindow: FakeInfoWindow,
  SymbolPath: { FORWARD_CLOSED_ARROW: "arrow", CIRCLE: "circle" }
} };
const L = undefined;
const windowObject = { google, GOOGLE_MAPS_API_KEY: "smoke-test-key", addEventListener() {} };
const context = {
  window: windowObject, document, L, google, buses: [], bookingRoutes: [], fetch: fetchMock,
  AbortController, Map, Set, URL, Date, Math, Number, String, Object, Array, Promise, console,
  requestAnimationFrame(callback) { const id = nextFrameId++; scheduledFrames.set(id, callback); return id; },
  cancelAnimationFrame(id) { scheduledFrames.delete(id); }
};

const buses = [
  { number: "B001", name: "Sample Operator A", location: "Chennai", lat: 13.0827, lng: 80.2707 },
  { number: "B002", name: "Sample Operator B", location: "Coimbatore", lat: 11.0168, lng: 76.9558 },
  { number: "B003", name: "Sample Operator C", location: "Madurai", lat: 9.9252, lng: 78.1198 }
];
const bookingRoutes = [{ from: "Chennai", to: "Coimbatore", bus: "B001" }];

async function fetchMock(url) {
  if (String(url).includes("/api/routes")) return { ok: true, json: async () => [] };
  routingRequests.push(String(url));
  if (routingFails) return { ok: true, json: async () => ({ code: "NoRoute", routes: [] }) };
  const parsed = new URL(url);
  const coordinates = parsed.pathname.split("/driving/")[1].split(";").map((pair) => pair.split(",").map(Number));
  const [start, end] = coordinates;
  return {
    ok: true,
    json: async () => ({ code: "Ok", routes: [{ distance: 250000, duration: 18000, geometry: { coordinates: [start, [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2], end] } }] })
  };
}

context.buses = buses;
context.bookingRoutes = bookingRoutes;
vm.runInNewContext(fs.readFileSync("static/js/map-tracker.js", "utf8"), context, { filename: "map-tracker.js" });

const pause = () => new Promise((resolve) => setTimeout(resolve, 10));
const renderedBusCount = () => (element("busStatusList").innerHTML.match(/data-map-bus=/g) || []).length;

(async () => {
  await pause();
  assert.equal(renderedBusCount(), 200, "default route renders the configured simulated fleet");
  assert.equal(element("mapRunningCount").textContent, "200");
  assert.equal(visibleRoadLines, 20, "road geometry is rendered for all corridors");
  assert.equal(scheduledFrames.size, 1, "only one animation frame loop is scheduled");

  element("mapRouteFrom").value = "Coimbatore";
  element("mapRouteTo").value = "Chennai";
  await context.window.showRouteForSelectedCities();
  assert.equal(renderedBusCount(), 200, "reverse route also renders the configured simulated fleet");
  assert.equal(visibleRoadLines, 20, "route focus preserves all corridor lines");
  assert.equal(scheduledFrames.size, 1, "reverse search leaves one animation loop");
  assert.match(element("mapRouteStatus").textContent, /focused Chennai → Coimbatore/);

  const requestCountBeforeRepeat = routingRequests.length;
  await context.window.showRouteForSelectedCities();
  assert.equal(routingRequests.length, requestCountBeforeRepeat, "successful route geometry is cached");
  assert.equal(visibleRoadLines, 20, "repeated search keeps all corridor lines");
  assert.equal(scheduledFrames.size, 1, "repeated search does not duplicate animation loops");

  element("mapRouteFrom").value = "Madurai";
  element("mapRouteTo").value = "Coimbatore";
  await context.window.showRouteForSelectedCities();
  assert.equal(renderedBusCount(), 200, "a second unrelated city pair also renders the configured simulated fleet");
  assert.equal(visibleRoadLines, 20, "route focus keeps all corridor lines");
  assert.equal(scheduledFrames.size, 1, "unrelated route keeps one animation loop");

  routingFails = true;
  element("mapRouteFrom").value = "Cuddalore";
  element("mapRouteTo").value = "Ooty";
  await context.window.showRouteForSelectedCities();
  assert.match(element("mapRouteStatus").textContent, /No preloaded corridor/);
  assert.equal(renderedBusCount(), 200, "unsupported routes keep the statewide bus list visible");
  assert.equal(visibleRoadLines, 20, "unsupported routes keep statewide corridor geometry");
  assert.equal(scheduledFrames.size, 1, "unsupported routes do not stop map animation");

  console.log("PASS map tracker smoke checks: 200 simulated buses, 20 corridor lines, corridor focus, OSRM cache, one animation loop, and unsupported-route handling.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

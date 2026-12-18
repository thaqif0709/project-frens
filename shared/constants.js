// Shared between the Node server (require) and the browser (window.SHARED).
// Everything about the deck layout, recipes and tuning numbers lives here.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SHARED = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TICK_RATE = 20; // server simulation + broadcast rate (Hz)
  const WORLD = { w: 960, h: 640 };
  const DECK = { x: 150, y: 150, w: 660, h: 380 }; // walkable deck
  const MAX_PLAYERS = 4;

  const PLAYER_RADIUS = 16;
  const PLAYER_SPEED = 190; // px/s
  const INTERACT_REACH = PLAYER_RADIUS + 24; // distance from player centre to a station edge
  const PICKUP_REACH = 44; // floor items
  const SWAT_REACH = 85;

  const T = 56; // station tile size
  const STATIONS = [
    // ingredient crates along the port (top) rail
    { id: 'crate_fish', type: 'crate', gives: 'fish', x: 290, y: 150, w: T, h: T },
    { id: 'crate_bun', type: 'crate', gives: 'bun', x: 360, y: 150, w: T, h: T },
    { id: 'crate_tortilla', type: 'crate', gives: 'tortilla', x: 430, y: 150, w: T, h: T },
    { id: 'crate_meat', type: 'crate', gives: 'meat', x: 500, y: 150, w: T, h: T },
    { id: 'crate_lettuce', type: 'crate', gives: 'lettuce', x: 570, y: 150, w: T, h: T },
    { id: 'trash', type: 'trash', x: 720, y: 150, w: T, h: T },
    // prep stations along the starboard (bottom) rail
    { id: 'board_1', type: 'board', x: 290, y: 474, w: T, h: T },
    { id: 'board_2', type: 'board', x: 360, y: 474, w: T, h: T },
    { id: 'grill_1', type: 'grill', x: 450, y: 474, w: T, h: T },
    { id: 'grill_2', type: 'grill', x: 520, y: 474, w: T, h: T },
    { id: 'delivery', type: 'delivery', x: 640, y: 482, w: 110, h: 48 },
    // plating counter island in the middle of the deck
    { id: 'plate_1', type: 'plate', x: 396, y: 312, w: T, h: T },
    { id: 'plate_2', type: 'plate', x: 452, y: 312, w: T, h: T },
    { id: 'plate_3', type: 'plate', x: 508, y: 312, w: T, h: T },
    // steering wheel at the stern
    { id: 'wheel', type: 'wheel', x: 214, y: 314, w: 40, h: 52 },
  ];
  const HELM_SPOT = { x: 192, y: 340 }; // where the helmsman stands

  // How each ingredient must be prepared before it can go on a plate.
  const INGREDIENTS = {
    fish: { label: 'Fish', prep: 'cooked' },
    meat: { label: 'Meat', prep: 'cooked' },
    lettuce: { label: 'Lettuce', prep: 'chopped' },
    bun: { label: 'Bun', prep: 'raw' },
    tortilla: { label: 'Tortilla', prep: 'raw' },
  };

  const RECIPES = {
    fish_taco: { name: 'Fish Taco', needs: ['tortilla', 'lettuce', 'fish'], price: 20 },
    burger: { name: 'Deck Burger', needs: ['bun', 'meat', 'lettuce'], price: 20 },
    surf_turf: { name: 'Surf & Turf Wrap', needs: ['tortilla', 'fish', 'meat'], price: 26 },
  };

  const ISLANDS = [
    { name: 'Crumb Cay', orders: 2, recipes: ['fish_taco', 'burger'] },
    { name: 'Port Nibble', orders: 3, recipes: ['fish_taco', 'burger', 'surf_turf'] },
    { name: 'Hangry Atoll', orders: 3, recipes: ['fish_taco', 'burger', 'surf_turf'] },
  ];

  const TUNING = {
    CHOP_SECONDS: 1.8,
    COOK_SECONDS: 6,
    BURN_SECONDS: 8, // extra time on the grill after cooked before it burns
    LEG_SECONDS: 40, // sailing time per leg when perfectly on course
    OFF_COURSE_SLOW: 0.75, // fraction of speed lost when fully off course
    DRIFT_RATE: 0.1, // course drift per second from wind
    DRIFT_BIAS: 0.03, // drift keeps growing in the direction it already leans
    STEER_RATE: 0.9, // course correction per second while steering
    ROCK_SECONDS: 4, // time fully off course before the hull finds a rock
    ROCK_PENALTY: 5,
    ORDER_PATIENCE: 95, // orders radioed ahead while sailing
    WALKUP_PATIENCE: 50, // orders placed at the dock
    ORDER_STAGGER: 9,
    MIN_DOCK_SECONDS: 4,
    MAX_TIP: 10,
    WAVE_MIN: 10,
    WAVE_MAX: 16,
    WAVE_WARN: 1.3,
    WAVE_TILT: 2.2,
    GULL_MIN: 13,
    GULL_MAX: 21,
    GULL_SPEED: 170,
    GULL_UNATTENDED: 110, // a plate with no crew this close is fair game
    THROW_SPEED: 430,
  };

  function distToRect(px, py, r) {
    const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
    const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
    return Math.hypot(dx, dy);
  }

  // The station a player standing at (px, py) would interact with, or null.
  function findStation(px, py) {
    let best = null;
    let bestD = INTERACT_REACH;
    for (const st of STATIONS) {
      const d = distToRect(px, py, st);
      if (d <= bestD) {
        bestD = d;
        best = st;
      }
    }
    return best;
  }

  // Can this item (as currently prepared) go on a plate?
  function isPlatable(item) {
    const ing = item && INGREDIENTS[item.k];
    return !!ing && item.s === ing.prep;
  }

  // Which recipe (id) do these plate contents make, if any?
  function recipeFor(contents) {
    const key = contents.slice().sort().join('+');
    for (const id of Object.keys(RECIPES)) {
      if (RECIPES[id].needs.slice().sort().join('+') === key) return id;
    }
    return null;
  }

  return {
    TICK_RATE, WORLD, DECK, MAX_PLAYERS, PLAYER_RADIUS, PLAYER_SPEED, INTERACT_REACH,
    PICKUP_REACH, SWAT_REACH, STATIONS, HELM_SPOT, INGREDIENTS, RECIPES, ISLANDS, TUNING,
    distToRect, findStation, isPlatable, recipeFor,
  };
});

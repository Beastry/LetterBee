/**
 * Public basemap for the postal map. No API key and no account.
 *
 * Style URL: OpenFreeMap Liberty, https://tiles.openfreemap.org/styles/liberty
 * The public instance does not require registration. See https://openfreemap.org/
 *
 * Licenses, as published by those projects:
 * - MapLibre GL JS: BSD-3-Clause.
 * - OpenFreeMap styles: MIT. Liberty is a fork of OSM Liberty
 *   (code BSD-3-Clause, design CC BY 4.0).
 * - OpenMapTiles: code BSD-3-Clause, design CC BY 4.0.
 * - Map data: OpenStreetMap, Open Database License (ODbL).
 *   https://www.openstreetmap.org/copyright
 * - Shaded relief in this style: Natural Earth, public domain.
 *
 * The page keeps an attribution line even when the style cannot load.
 * Post office coordinates never come from this service.
 */
export const MAP_BASEMAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";

export const MAP_BASEMAP_ATTRIBUTION =
  "底图 © OpenFreeMap © OpenMapTiles © OpenStreetMap 贡献者（ODbL）。底图载入失败时，仍按仓库里的固定坐标画示意图。";

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTheme } from "../../context/ThemeContext";
import { authHeaders } from "../../context/AppContext";

import cabuyaoGeojson from "./cabuyao-barangays.geojson.json";

const PROD_API_URL = "https://tax-predict.vercel.app";
const API_URL =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) ||
  process.env.REACT_APP_API_URL ||
  (typeof window !== "undefined" && window.location.hostname !== "localhost"
    ? ""
    : "http://localhost:5000");

const COLORS = {
  none: {
    fill: "#86efac",
    extrusion: "#4ade80",
    border: "#16a34a",
    badge: "#dcfce7",
    darkBadge: "rgba(74, 222, 128, 0.16)",
    text: "#15803d",
    darkText: "#86efac",
    label: "NO TAX GAP",
  },
  gap: {
    fill: "#fde047",
    extrusion: "#facc15",
    border: "#ca8a04",
    badge: "#fef9c3",
    darkBadge: "rgba(250, 204, 21, 0.16)",
    text: "#a16207",
    darkText: "#fde047",
    label: "TAX GAP",
  },
  high: {
    fill: "#fca5a5",
    extrusion: "#f87171",
    border: "#dc2626",
    badge: "#fee2e2",
    darkBadge: "rgba(248, 113, 113, 0.16)",
    text: "#dc2626",
    darkText: "#fca5a5",
    label: "HIGH TAX GAP",
  },
  noData: {
    fill: "#cbd5e1",
    extrusion: "#94a3b8",
    border: "#64748b",
    badge: "#f1f5f9",
    darkBadge: "rgba(181, 186, 193, 0.16)",
    text: "#475569",
    darkText: "#b5bac1",
    label: "NO DATA",
  },
};

const DEFAULT_3D_PITCH = 48;
const DEFAULT_3D_BEARING = -14;

// Map view modes. "terrain" drapes the heatmap colors over real elevation
// with 3D buildings; "extruded" is the original pillar view; "flat" is 2D.
const VIEW_MODES = [
  { id: "terrain", label: "3D Terrain" },
  { id: "extruded", label: "3D Pillars" },
  { id: "flat", label: "2D Flat" },
];

// Free elevation tiles (AWS Open Data, Terrarium encoding). No API key.
const TERRAIN_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const TERRAIN_ATTRIBUTION =
  'Terrain: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">AWS Terrain Tiles</a>';
// Free OpenStreetMap vector tiles with building footprints. No API key.
const BUILDINGS_TILEJSON = "https://tiles.openfreemap.org/planet";
const BOUNDARY_ATTRIBUTION =
  "Barangay boundaries: NAMRIA &amp; PSA, via OCHA COD-AB (CC BY-IGO)";
const DEFAULT_TERRAIN_EXAGGERATION = 1.5;

function buildingColor(dark) {
  return dark ? "#5c6070" : "#e5e7eb";
}

// Show the layers for one view mode and switch terrain on or off.
// Terrain and building tiles are only downloaded while their layers are on.
function applyViewMode(map, mode, exaggeration) {
  const setVisible = (layerId, visible) => {
    if (map.getLayer(layerId)) {
      map.setLayoutProperty(layerId, "visibility", visible ? "visible" : "none");
    }
  };
  setVisible("terrain-hillshade", mode === "terrain");
  setVisible("buildings-3d", mode === "terrain");
  setVisible("cabuyao-3d-extrusion", mode === "extruded");
  map.setTerrain(mode === "terrain" ? { source: "terrain-dem", exaggeration } : null);
}

function normalizeName(value) {
  if (!value) return "";
  return String(value)
    .toLowerCase()
    .trim()
    .replace(/^barangay\s+/i, "")
    .replace(/^brgy\.\s*/i, "")
    .replace(/^brgy\s+/i, "")
    .replace(/[-_]+/g, "")
    .replace(/\s+/g, " ");
}

function formatMoney(value) {
  const number = Number(value || 0);
  return `₱${number.toLocaleString("en-PH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

function formatMillions(value) {
  const number = Number(value || 0);
  if (number >= 1000000) {
    return `₱${(number / 1000000).toFixed(2)}M`;
  }
  if (number >= 1000) {
    return `₱${(number / 1000).toFixed(1)}K`;
  }
  return `₱${number.toLocaleString("en-PH")}`;
}

function getStatus(gap) {
  const value = Number(gap || 0);
  if (value === 0) return "none";
  if (value <= 2000000) return "gap";
  return "high";
}

function getBarangayName(feature) {
  const properties = feature?.properties || {};
  return (
    properties.adm4_en ||
    properties.brgy_name ||
    properties.BRGY_NAME ||
    properties.barangay ||
    properties.BARANGAY ||
    properties.name ||
    "Unknown Barangay"
  );
}

function getFeatureBounds(feature) {
  const bounds = new maplibregl.LngLatBounds();
  const geom = feature?.geometry;
  if (!geom) return bounds;

  const extendCoords = (coords) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === "number" && typeof coords[1] === "number") {
      bounds.extend([coords[0], coords[1]]);
    } else {
      coords.forEach(extendCoords);
    }
  };

  extendCoords(geom.coordinates);
  return bounds;
}

function getCollectionBounds(featureCollection) {
  const bounds = new maplibregl.LngLatBounds();
  (featureCollection?.features || []).forEach((f) => {
    const fb = getFeatureBounds(f);
    if (!fb.isEmpty()) bounds.extend(fb);
  });
  return bounds;
}

function buildCabuyaoInverseMask(featureCollection) {
  const holes = [];
  (featureCollection?.features || []).forEach((feature) => {
    const geom = feature?.geometry;
    if (!geom) return;
    if (geom.type === "Polygon" && Array.isArray(geom.coordinates?.[0])) {
      holes.push(geom.coordinates[0]);
    } else if (geom.type === "MultiPolygon" && Array.isArray(geom.coordinates)) {
      geom.coordinates.forEach((poly) => {
        if (Array.isArray(poly?.[0])) {
          holes.push(poly[0]);
        }
      });
    }
  });

  const worldRing = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [worldRing, ...holes],
        },
      },
    ],
  };
}

export default function CabuyaoheatmapPage() {
  const { isDark } = useTheme();

  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [viewMode, setViewMode] = useState("terrain");
  const [terrainExaggeration, setTerrainExaggeration] = useState(DEFAULT_TERRAIN_EXAGGERATION);
  const is3D = viewMode !== "flat";
  const [heightMetric, setHeightMetric] = useState("actualGap");
  const [selectedKey, setSelectedKey] = useState(null);
  const [mapReady, setMapReady] = useState(false);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const popupRef = useRef(null);
  const hoveredIdRef = useRef(null);
  const lookupRef = useRef({});
  const enrichedRef = useRef(null);
  const isDarkRef = useRef(isDark);
  const viewModeRef = useRef(viewMode);
  const exaggerationRef = useRef(terrainExaggeration);

  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    exaggerationRef.current = terrainExaggeration;
  }, [terrainExaggeration]);

  useEffect(() => {
    let mounted = true;

    async function fetchFromBase(baseUrl) {
      const response = await fetch(`${baseUrl}/api/predictions?limit=10000`, {
        headers: authHeaders(),
      });
      if (!response.ok) {
        throw new Error(`Prediction API returned ${response.status}`);
      }
      const result = await response.json();
      return Array.isArray(result)
        ? result
        : result?.predictions || result?.rows || result?.data || [];
    }

    async function loadPredictions() {
      try {
        setLoading(true);
        setError("");

        let rows = [];
        try {
          rows = await fetchFromBase(API_URL);
        } catch (localErr) {
          if (API_URL.includes("localhost")) {
            rows = await fetchFromBase(PROD_API_URL);
          } else {
            throw localErr;
          }
        }

        if (mounted) {
          setPredictions(Array.isArray(rows) ? rows : []);
        }
      } catch (err) {
        console.error("Prediction loading error:", err);
        if (mounted) {
          setPredictions([]);
          setError(
            "Prediction data could not be loaded. Showing the Cabuyao map without prediction values."
          );
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    loadPredictions();
    return () => {
      mounted = false;
    };
  }, []);

  const barangayLookup = useMemo(() => {
    const grouped = {};

    predictions.forEach((row) => {
      const barangay =
        row?.barangay ||
        row?.barangay_name ||
        row?.brgy_name ||
        row?.BRGY_NAME ||
        row?.Barangay ||
        "";

      const key = normalizeName(barangay);
      if (!key) return;

      if (!grouped[key]) {
        grouped[key] = {
          barangay: barangay || key,
          actualGap: 0,
          historicalGap: 0,
          forecastedRevenue: 0,
          actualCollected: 0,
          performanceValues: [],
          recordCount: 0,
        };
      }

      const item = grouped[key];
      item.actualGap += Number(
        row?.actual_tax_gap ?? row?.tax_gap ?? row?.taxGap ?? 0
      );
      item.historicalGap += Number(
        row?.previous_tax_gap ??
          row?.previous_actual_tax_gap ??
          row?.historical_tax_gap ??
          row?.prior_tax_gap ??
          0
      );
      item.forecastedRevenue += Number(
        row?.forecasted_revenue ??
          row?.forecast_revenue ??
          row?.predicted_revenue ??
          row?.forecast ??
          0
      );
      item.actualCollected += Number(
        row?.actual_collected ??
          row?.actual_revenue ??
          row?.collected_revenue ??
          row?.revenue_collected ??
          0
      );

      const performance =
        row?.performance_score ?? row?.performance ?? row?.performanceScore;
      if (
        performance !== null &&
        performance !== undefined &&
        performance !== ""
      ) {
        item.performanceValues.push(Number(performance));
      }

      item.recordCount += 1;
    });

    Object.values(grouped).forEach((item) => {
      if (item.performanceValues.length > 0) {
        const total = item.performanceValues.reduce((s, v) => s + v, 0);
        item.performance = Math.round(total / item.performanceValues.length);
      } else {
        item.performance = null;
      }
      delete item.performanceValues;
      item.status = getStatus(item.actualGap);
    });

    return grouped;
  }, [predictions]);

  useEffect(() => {
    lookupRef.current = barangayLookup;
  }, [barangayLookup]);

  const geojson = useMemo(() => cabuyaoGeojson, []);
  const inverseMaskGeojson = useMemo(
    () => buildCabuyaoInverseMask(geojson),
    [geojson]
  );

  const barangays = useMemo(() => {
    if (!geojson?.features) return [];

    return geojson.features
      .map((feature, idx) => {
        const name = getBarangayName(feature);
        const key = normalizeName(name);
        const data = barangayLookup[key];

        return {
          feature,
          featureId: idx + 1,
          name,
          key,
          actualGap: data?.actualGap || 0,
          historicalGap: data?.historicalGap || 0,
          forecastedRevenue: data?.forecastedRevenue || 0,
          actualCollected: data?.actualCollected || 0,
          performance: data?.performance ?? null,
          status: data?.status || "noData",
          recordCount: data?.recordCount || 0,
        };
      })
      .sort((a, b) => b.actualGap - a.actualGap);
  }, [geojson, barangayLookup]);

  const filteredBarangays = useMemo(() => {
    return barangays.filter(
      (item) => statusFilter === "ALL" || item.status === statusFilter
    );
  }, [barangays, statusFilter]);

  const summary = useMemo(() => {
    const tracked = barangays.filter((item) => item.status !== "noData");
    const totalTaxGap = tracked.reduce((sum, item) => sum + item.actualGap, 0);
    const highTaxGap = tracked.filter((item) => item.status === "high").length;

    const performanceValues = tracked
      .map((item) => item.performance)
      .filter((v) => v !== null && v !== undefined && !Number.isNaN(Number(v)));

    const averagePerformance =
      performanceValues.length > 0
        ? Math.round(
            performanceValues.reduce((s, v) => s + Number(v), 0) /
              performanceValues.length
          )
        : 0;

    const forecastedRevenue = tracked.reduce(
      (sum, item) => sum + item.forecastedRevenue,
      0
    );
    const actualCollected = tracked.reduce(
      (sum, item) => sum + item.actualCollected,
      0
    );

    return {
      totalBarangays: barangays.length,
      trackedBarangays: tracked.length,
      totalTaxGap,
      highTaxGap,
      averagePerformance,
      forecastedRevenue,
      actualCollected,
    };
  }, [barangays]);

  const enrichedGeojson = useMemo(() => {
    const features = geojson?.features || [];
    const maxMetricVal = Math.max(
      1,
      ...features.map((f) => {
        const key = normalizeName(getBarangayName(f));
        const d = barangayLookup[key];
        if (!d) return 0;
        return heightMetric === "forecastedRevenue"
          ? d.forecastedRevenue
          : d.actualGap;
      })
    );

    return {
      type: "FeatureCollection",
      features: features.map((feature, idx) => {
        const name = getBarangayName(feature);
        const key = normalizeName(name);
        const data = barangayLookup[key];
        const status = data?.status || "noData";
        const color = COLORS[status];
        const matchesFilter = statusFilter === "ALL" || status === statusFilter;
        const isSelected = selectedKey === key;

        const rawMetric = data
          ? heightMetric === "forecastedRevenue"
            ? data.forecastedRevenue
            : data.actualGap
          : 0;

        const normalizedRatio = Math.max(0, rawMetric / maxMetricVal);
        const computed3DHeight = !matchesFilter
          ? 25
          : status === "noData"
          ? 120
          : Math.round(180 + Math.pow(normalizedRatio, 0.8) * 1420);

        return {
          ...feature,
          id: idx + 1,
          properties: {
            ...(feature.properties || {}),
            _displayName: name,
            _key: key,
            _status: status,
            _fill2D: isSelected ? "#60a5fa" : color.fill,
            _fill3D: isSelected ? "#5865f2" : color.extrusion,
            _borderColor: isSelected ? "#5865f2" : color.border,
            _height: viewMode === "extruded" ? computed3DHeight : 0,
            // Lighter over terrain, so hillshade and buildings show through.
            _opacity2D: matchesFilter ? (viewMode === "terrain" ? 0.5 : 0.65) : 0.15,
            _opacity3D: matchesFilter ? 0.88 : 0.18,
            _lineWidth: isSelected ? 3.5 : 2,
          },
        };
      }),
    };
  }, [geojson, barangayLookup, statusFilter, viewMode, heightMetric, selectedKey]);

  useEffect(() => {
    enrichedRef.current = enrichedGeojson;
  }, [enrichedGeojson]);

  const buildTooltipHTML = useCallback((name, key) => {
    const dark = isDarkRef.current;
    const titleColor = dark ? "#f2f3f5" : "#0f172a";
    const labelColor = dark ? "#b5bac1" : "#475569";
    const dividerColor = dark ? "#3f4147" : "#e2e8f0";

    const data = lookupRef.current[key];
    if (!data) {
      return `<div style="min-width:195px;font-family:Inter,Arial,sans-serif;padding:2px;">
        <div style="font-size:15px;font-weight:800;margin-bottom:6px;color:${titleColor};">${name}</div>
        <div style="display:inline-block;padding:3px 8px;border-radius:999px;background:${dark ? "#383a40" : "#f1f5f9"};color:${labelColor};font-size:10.5px;font-weight:800;margin-bottom:6px;">NO DATA</div>
        <div style="font-size:12px;color:${labelColor};font-weight:500;">No prediction data is currently available for this barangay.</div>
      </div>`;
    }

    const status = data.status || "noData";
    const statusColor = COLORS[status];
    const badgeBg = dark ? statusColor.darkBadge : statusColor.badge;
    const accentText = dark ? statusColor.darkText : statusColor.text;
    const performance =
      data.performance !== null && data.performance !== undefined
        ? `${Math.round(data.performance)}%`
        : "N/A";

    return `<div style="min-width:235px;font-family:Inter,Arial,sans-serif;padding:3px;">
      <div style="font-size:15.5px;font-weight:800;color:${titleColor};margin-bottom:5px;">${name}</div>
      <div style="display:inline-block;padding:3px 9px;border-radius:999px;background:${badgeBg};color:${accentText};font-size:10.5px;font-weight:800;margin-bottom:9px;">${statusColor.label}</div>
      <div style="border-top:1px solid ${dividerColor};padding-top:7px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:12px;">
          <span style="color:${labelColor};font-weight:600;">Performance</span>
          <strong style="color:${titleColor};">${performance}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:12px;">
          <span style="color:${labelColor};font-weight:600;">Actual Tax Gap</span>
          <strong style="color:${accentText};">${formatMoney(data.actualGap)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;font-size:12px;">
          <span style="color:${labelColor};font-weight:600;">Forecasted Revenue</span>
          <strong style="color:${titleColor};">${formatMoney(data.forecastedRevenue)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;">
          <span style="color:${labelColor};font-weight:600;">Actual Collected</span>
          <strong style="color:${titleColor};">${formatMoney(data.actualCollected)}</strong>
        </div>
      </div>
    </div>`;
  }, []);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialBounds = getCollectionBounds(geojson);
    const startDark = isDarkRef.current;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          "osm-tiles": {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: 19,
            attribution: "&copy; OpenStreetMap contributors",
          },
          // Two DEM sources from the same tiles: MapLibre recommends keeping
          // the terrain mesh and the hillshade on separate sources.
          "terrain-dem": {
            type: "raster-dem",
            tiles: [TERRAIN_TILES],
            encoding: "terrarium",
            tileSize: 256,
            maxzoom: 15,
            attribution: TERRAIN_ATTRIBUTION,
          },
          "hillshade-dem": {
            type: "raster-dem",
            tiles: [TERRAIN_TILES],
            encoding: "terrarium",
            tileSize: 256,
            maxzoom: 15,
          },
          openfreemap: {
            type: "vector",
            url: BUILDINGS_TILEJSON,
            // Only request building tiles around Cabuyao.
            bounds: initialBounds.isEmpty()
              ? undefined
              : [
                  initialBounds.getWest() - 0.01,
                  initialBounds.getSouth() - 0.01,
                  initialBounds.getEast() + 0.01,
                  initialBounds.getNorth() + 0.01,
                ],
          },
        },
        layers: [
          {
            id: "osm-basemap",
            type: "raster",
            source: "osm-tiles",
            paint: {
              "raster-saturation": startDark ? -0.75 : -0.35,
              "raster-brightness-min": startDark ? 0 : 0.1,
              "raster-brightness-max": startDark ? 0.36 : 1,
              "raster-contrast": startDark ? 0.22 : 0,
              "raster-opacity": 0.92,
            },
          },
          {
            id: "terrain-hillshade",
            type: "hillshade",
            source: "hillshade-dem",
            layout: { visibility: "none" },
            paint: {
              "hillshade-exaggeration": 0.45,
              "hillshade-shadow-color": startDark ? "#000000" : "#475569",
              "hillshade-highlight-color": startDark ? "#6b7280" : "#ffffff",
              "hillshade-accent-color": startDark ? "#1e1f22" : "#94a3b8",
            },
          },
        ],
      },
      bounds: !initialBounds.isEmpty() ? initialBounds : undefined,
      fitBoundsOptions: {
        padding: { top: 55, bottom: 35, left: 30, right: 30 },
        pitch: DEFAULT_3D_PITCH,
        bearing: DEFAULT_3D_BEARING,
        maxZoom: 14,
      },
      minZoom: 10.5,
      maxZoom: 19,
      maxPitch: 75,
      antialias: true,
    });

    map.addControl(
      new maplibregl.NavigationControl({
        visualizePitch: true,
        showCompass: true,
        showZoom: true,
      }),
      "top-right"
    );

    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 14,
      maxWidth: "280px",
    });
    popupRef.current = popup;

    map.on("load", () => {
      const initialData = enrichedRef.current || geojson;

      map.addSource("cabuyao-outside-mask", {
        type: "geojson",
        data: inverseMaskGeojson,
      });

      map.addLayer({
        id: "cabuyao-outside-fade",
        type: "fill",
        source: "cabuyao-outside-mask",
        paint: {
          "fill-color": startDark ? "#2b2d31" : "#f8fafc",
          "fill-opacity": 0.86,
        },
      });

      map.addSource("cabuyao-barangays", {
        type: "geojson",
        data: initialData,
        attribution: BOUNDARY_ATTRIBUTION,
      });

      map.addLayer({
        id: "cabuyao-2d-fill",
        type: "fill",
        source: "cabuyao-barangays",
        paint: {
          "fill-color": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            "#93c5fd",
            ["get", "_fill2D"],
          ],
          "fill-opacity": ["get", "_opacity2D"],
        },
      });

      map.addLayer({
        id: "cabuyao-borders",
        type: "line",
        source: "cabuyao-barangays",
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            startDark ? "#f2f3f5" : "#0f172a",
            ["get", "_borderColor"],
          ],
          "line-width": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            3.5,
            ["get", "_lineWidth"],
          ],
          "line-opacity": 1,
        },
      });

      map.addLayer({
        id: "cabuyao-3d-extrusion",
        type: "fill-extrusion",
        source: "cabuyao-barangays",
        paint: {
          "fill-extrusion-color": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            "#60a5fa",
            ["get", "_fill3D"],
          ],
          "fill-extrusion-height": ["get", "_height"],
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": ["get", "_opacity3D"],
          "fill-extrusion-vertical-gradient": true,
        },
      });

      // OpenStreetMap buildings. Most have no recorded height, so those get
      // a default of about one or two storeys. They grow in as you zoom in.
      map.addLayer({
        id: "buildings-3d",
        type: "fill-extrusion",
        source: "openfreemap",
        "source-layer": "building",
        minzoom: 13,
        // hide_3d marks outlines whose parts are drawn separately.
        filter: ["!=", ["get", "hide_3d"], true],
        layout: { visibility: "none" },
        paint: {
          "fill-extrusion-color": buildingColor(startDark),
          "fill-extrusion-height": [
            "interpolate",
            ["linear"],
            ["zoom"],
            13,
            0,
            14.5,
            ["coalesce", ["get", "render_height"], 6],
          ],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.92,
        },
      });

      applyViewMode(map, viewModeRef.current, exaggerationRef.current);

      map.resize();
      if (!initialBounds.isEmpty()) {
        map.fitBounds(initialBounds, {
          padding: { top: 55, bottom: 35, left: 30, right: 30 },
          pitch: DEFAULT_3D_PITCH,
          bearing: DEFAULT_3D_BEARING,
          maxZoom: 14,
          duration: 0,
        });
      }

      const handleMouseMove = (e) => {
        if (!e.features || e.features.length === 0) return;
        map.getCanvas().style.cursor = "pointer";

        const feat = e.features[0];
        const fid = feat.id;
        if (hoveredIdRef.current !== null && hoveredIdRef.current !== fid) {
          map.setFeatureState(
            { source: "cabuyao-barangays", id: hoveredIdRef.current },
            { hover: false }
          );
        }
        if (fid !== undefined && fid !== null) {
          hoveredIdRef.current = fid;
          map.setFeatureState(
            { source: "cabuyao-barangays", id: fid },
            { hover: true }
          );
        }

        const props = feat.properties || {};
        const name = props._displayName || getBarangayName(feat);
        const key = props._key || normalizeName(name);

        popup
          .setLngLat(e.lngLat)
          .setHTML(buildTooltipHTML(name, key))
          .addTo(map);
      };

      const handleMouseLeave = () => {
        map.getCanvas().style.cursor = "";
        if (hoveredIdRef.current !== null) {
          map.setFeatureState(
            { source: "cabuyao-barangays", id: hoveredIdRef.current },
            { hover: false }
          );
          hoveredIdRef.current = null;
        }
        popup.remove();
      };

      const handleClick = (e) => {
        if (!e.features || e.features.length === 0) return;
        const feat = e.features[0];
        const key = feat.properties?._key || normalizeName(getBarangayName(feat));
        setSelectedKey((prev) => (prev === key ? null : key));
      };

      map.on("mousemove", "cabuyao-3d-extrusion", handleMouseMove);
      map.on("mousemove", "cabuyao-2d-fill", handleMouseMove);
      map.on("mouseleave", "cabuyao-3d-extrusion", handleMouseLeave);
      map.on("mouseleave", "cabuyao-2d-fill", handleMouseLeave);
      map.on("click", "cabuyao-3d-extrusion", handleClick);
      map.on("click", "cabuyao-2d-fill", handleClick);

      setMapReady(true);
    });

    mapRef.current = map;

    return () => {
      popup.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [geojson, inverseMaskGeojson, buildTooltipHTML]);

  // Sync map basemap & mask colors when toggling Light / Dark Mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (map.getLayer("osm-basemap")) {
      map.setPaintProperty(
        "osm-basemap",
        "raster-saturation",
        isDark ? -0.75 : -0.35
      );
      map.setPaintProperty(
        "osm-basemap",
        "raster-brightness-min",
        isDark ? 0 : 0.1
      );
      map.setPaintProperty(
        "osm-basemap",
        "raster-brightness-max",
        isDark ? 0.36 : 1
      );
      map.setPaintProperty("osm-basemap", "raster-contrast", isDark ? 0.22 : 0);
    }

    if (map.getLayer("cabuyao-outside-fade")) {
      map.setPaintProperty(
        "cabuyao-outside-fade",
        "fill-color",
        isDark ? "#2b2d31" : "#f8fafc"
      );
    }

    if (map.getLayer("terrain-hillshade")) {
      map.setPaintProperty("terrain-hillshade", "hillshade-shadow-color", isDark ? "#000000" : "#475569");
      map.setPaintProperty("terrain-hillshade", "hillshade-highlight-color", isDark ? "#6b7280" : "#ffffff");
      map.setPaintProperty("terrain-hillshade", "hillshade-accent-color", isDark ? "#1e1f22" : "#94a3b8");
    }

    if (map.getLayer("buildings-3d")) {
      map.setPaintProperty("buildings-3d", "fill-extrusion-color", buildingColor(isDark));
    }
  }, [isDark, mapReady]);

  // Apply a new terrain height exaggeration while in terrain mode.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || viewModeRef.current !== "terrain") return;
    map.setTerrain({ source: "terrain-dem", exaggeration: terrainExaggeration });
  }, [terrainExaggeration, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource("cabuyao-barangays");
    if (src && enrichedGeojson) {
      src.setData(enrichedGeojson);
    }
  }, [enrichedGeojson, mapReady]);

  const handleSetViewMode = (nextMode) => {
    setViewMode(nextMode);
    viewModeRef.current = nextMode;
    const next3D = nextMode !== "flat";
    const map = mapRef.current;
    if (!map) return;

    applyViewMode(map, nextMode, exaggerationRef.current);

    const bounds = getCollectionBounds(geojson);
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, {
        padding: { top: 55, bottom: 35, left: 30, right: 30 },
        pitch: next3D ? DEFAULT_3D_PITCH : 0,
        bearing: next3D ? DEFAULT_3D_BEARING : 0,
        maxZoom: 14,
        duration: 650,
      });
    }
  };

  const handleResetView = () => {
    setSelectedKey(null);
    const map = mapRef.current;
    if (!map) return;
    const bounds = getCollectionBounds(geojson);
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, {
        padding: { top: 55, bottom: 35, left: 30, right: 30 },
        pitch: is3D ? DEFAULT_3D_PITCH : 0,
        bearing: is3D ? DEFAULT_3D_BEARING : 0,
        maxZoom: 14,
        duration: 750,
      });
    }
  };

  const handleFocusBarangay = (item) => {
    const isSame = selectedKey === item.key;
    setSelectedKey(isSame ? null : item.key);
    const map = mapRef.current;
    if (!map) return;

    if (isSame) {
      handleResetView();
      return;
    }

    const bounds = getFeatureBounds(item.feature);
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, {
        padding: { top: 80, bottom: 80, left: 80, right: 80 },
        pitch: is3D ? 55 : 0,
        maxZoom: 15,
        duration: 800,
      });
    }
  };

  const panelBg = isDark ? "#383a40" : "#ffffff";
  const panelBorder = isDark ? "#3f4147" : "#e2e8f0";
  const headingColor = isDark ? "#f2f3f5" : "#0f172a";
  const subTextColor = isDark ? "#b5bac1" : "#334155";

  return (
    <div>
      {/* SECTION 1: KEY PERFORMANCE STATISTICS OVERVIEW (PASTEL PALETTE) */}
      <div
        style={{
          background: panelBg,
          border: `1px solid ${panelBorder}`,
          borderRadius: 14,
          padding: "20px 24px",
          marginBottom: 20,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            marginBottom: 16,
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              fontSize: 16.5,
              fontWeight: 800,
              color: headingColor,
            }}
          >
            Key Performance Statistics Overview
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 14,
          }}
        >
          {/* 1. PASTEL SKY BLUE */}
          <OverviewCard
            isDark={isDark}
            title="Barangays Tracked"
            value={`${summary.trackedBarangays}/${summary.totalBarangays}`}
            lightSurface="#eff6ff"
            darkSurface="#283347"
            borderColor="#60a5fa"
            valueColor={isDark ? "#93c5fd" : "#1d4ed8"}
            coverColor="#93c5fd"
            subtitle="Cabuyao barangays actively monitored."
            hoverDescription="Total number of Cabuyao barangays with active business tax records and ML predictions mapped in the GIS system."
          />

          {/* 2. PASTEL CORAL RED */}
          <OverviewCard
            isDark={isDark}
            title="Total Tax Gap"
            value={formatMillions(summary.totalTaxGap)}
            lightSurface="#fef2f2"
            darkSurface="#3e292d"
            borderColor="#f87171"
            valueColor={isDark ? "#fca5a5" : "#dc2626"}
            coverColor="#fca5a5"
            subtitle={`Full amount: ${formatMoney(summary.totalTaxGap)} based on current prediction data.`}
            hoverDescription="Cumulative revenue shortfall across all barangays between the ML-forecasted tax target and actual tax collections."
          />

          {/* 3. PASTEL PEACH ORANGE */}
          <OverviewCard
            isDark={isDark}
            title="High Tax Gap"
            value={summary.highTaxGap}
            lightSurface="#fff7ed"
            darkSurface="#3e3127"
            borderColor="#fb923c"
            valueColor={isDark ? "#fdba74" : "#ea580c"}
            coverColor="#fdba74"
            subtitle="Number of barangays with gap exceeding ₱2,000,000."
            hoverDescription="Count of high-risk barangays where the uncollected tax gap exceeds ₱2,000,000 and requires priority BPLO field inspection."
          />

          {/* 4. PASTEL BLUE-GREEN */}
          <OverviewCard
            isDark={isDark}
            title="Average Performance"
            value={`${summary.averagePerformance}%`}
            lightSurface="#f0fdfa"
            darkSurface="#253737"
            borderColor="#2dd4bf"
            valueColor={isDark ? "#5eead4" : "#0d9488"}
            coverColor="#5eead4"
            subtitle="Overall collection performance average across tracked barangays."
            hoverDescription="Average business tax compliance and collection efficiency score computed across all monitored barangays."
          />

          {/* 5. PASTEL YELLOW */}
          <OverviewCard
            isDark={isDark}
            title="Forecasted Revenue"
            value={formatMoney(summary.forecastedRevenue)}
            lightSurface="#fefce8"
            darkSurface="#3b3626"
            borderColor="#facc15"
            valueColor={isDark ? "#fde047" : "#a16207"}
            coverColor="#fde047"
            subtitle="Total expected tax revenue calculated across all barangays."
            hoverDescription="Total expected business tax revenue predicted by the Gradient Boosting model across all Cabuyao barangays."
          />

          {/* 6. PASTEL MINT GREEN */}
          <OverviewCard
            isDark={isDark}
            title="Actual Collected"
            value={formatMoney(summary.actualCollected)}
            lightSurface="#f0fdf4"
            darkSurface="#273832"
            borderColor="#4ade80"
            valueColor={isDark ? "#86efac" : "#15803d"}
            coverColor="#86efac"
            subtitle="Total tax revenue successfully collected to date."
            hoverDescription="Total verified business tax revenue remitted and recorded across all Cabuyao barangays."
          />
        </div>
      </div>

      {/* SECTION 2: CABUYAO TAX GAP ANALYSIS & BARANGAY BREAKDOWN */}
      <div
        style={{
          background: panelBg,
          border: `1px solid ${panelBorder}`,
          borderRadius: 14,
          overflow: "hidden",
        }}
      >
        {/* HEADER */}
        <div
          style={{
            padding: "18px 24px",
            borderBottom: `1px solid ${panelBorder}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: 17,
                fontWeight: 800,
                color: headingColor,
              }}
            >
              Cabuyao Tax Gap Analysis &amp; Barangay Breakdown
            </h2>
            <p
              style={{
                margin: "4px 0 0 0",
                color: subTextColor,
                fontSize: 13.5,
                fontWeight: 500,
              }}
            >
              Interactive 2D &amp; 3D heatmap (right-drag or Ctrl+drag to tilt/rotate) alongside granular barangay predictions.
            </p>
          </div>

          <Legend isDark={isDark} />
        </div>

        {loading && (
          <div
            style={{
              padding: "12px 24px",
              background: isDark ? "#283347" : "#eff6ff",
              color: isDark ? "#93c5fd" : "#1d4ed8",
              fontSize: 13.5,
              fontWeight: 600,
              borderBottom: `1px solid ${panelBorder}`,
            }}
          >
            Loading prediction data...
          </div>
        )}

        {error && (
          <div
            style={{
              padding: "12px 24px",
              background: isDark ? "#3e3127" : "#fff7ed",
              color: isDark ? "#fdba74" : "#c2410c",
              fontSize: 13.5,
              fontWeight: 600,
              borderBottom: `1px solid ${panelBorder}`,
            }}
          >
            {error}
          </div>
        )}

        {/* SPLIT BODY: LEFT MAP | RIGHT BARANGAY BREAKDOWN TABLE */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(420px, 50%) 1fr",
            minHeight: 700,
          }}
        >
          {/* LEFT: MAPLIBRE GL 2D/3D MAP */}
          <div
            style={{
              borderRight: `1px solid ${panelBorder}`,
              position: "relative",
              minHeight: 700,
              isolation: "isolate",
              background: isDark ? "#2b2d31" : "#f8fafc",
            }}
          >
            {/* FLOATING 3D / 2D & EXTRUSION CONTROLS */}
            <div
              style={{
                position: "absolute",
                top: 12,
                left: 12,
                zIndex: 10,
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                background: isDark
                  ? "rgba(43, 45, 49, 0.94)"
                  : "rgba(255, 255, 255, 0.95)",
                backdropFilter: "blur(6px)",
                padding: 6,
                borderRadius: 10,
                border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
                boxShadow: "0 4px 12px rgba(0, 0, 0, 0.22)",
              }}
            >
              {VIEW_MODES.map((mode) => {
                const active = viewMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => handleSetViewMode(mode.id)}
                    style={{
                      padding: "5px 10px",
                      fontSize: 11.5,
                      fontWeight: 700,
                      borderRadius: 6,
                      border: "none",
                      cursor: "pointer",
                      background: active
                        ? isDark
                          ? "#5865f2"
                          : "#3b82f6"
                        : "transparent",
                      color: active
                        ? "#ffffff"
                        : isDark
                        ? "#dbdee1"
                        : "#334155",
                    }}
                  >
                    {mode.label}
                  </button>
                );
              })}

              {viewMode === "terrain" && (
                <label
                  title="Exaggerate terrain height. Cabuyao is mostly flat near the lake and rises toward Mt. Makiling."
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "0 6px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: isDark ? "#dbdee1" : "#334155",
                  }}
                >
                  Height ×{terrainExaggeration.toFixed(1)}
                  <input
                    type="range"
                    min={1}
                    max={4}
                    step={0.5}
                    value={terrainExaggeration}
                    onChange={(e) => setTerrainExaggeration(Number(e.target.value))}
                    style={{ width: 80, accentColor: isDark ? "#5865f2" : "#3b82f6" }}
                  />
                </label>
              )}

              {viewMode === "extruded" && (
                <select
                  value={heightMetric}
                  onChange={(e) => setHeightMetric(e.target.value)}
                  title="3D Column Height Metric"
                  style={{
                    padding: "4px 8px",
                    fontSize: 11.5,
                    fontWeight: 600,
                    borderRadius: 6,
                    border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
                    background: isDark ? "#1e1f22" : "#f8fafc",
                    color: isDark ? "#f2f3f5" : "#0f172a",
                    cursor: "pointer",
                  }}
                >
                  <option value="actualGap">Height: Tax Gap</option>
                  <option value="forecastedRevenue">Height: Forecast</option>
                </select>
              )}

              <button
                type="button"
                onClick={handleResetView}
                style={{
                  padding: "5px 9px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
                  background: isDark ? "#383a40" : "#ffffff",
                  color: isDark ? "#f2f3f5" : "#334155",
                  cursor: "pointer",
                }}
              >
                Reset View
              </button>
            </div>

            <div
              ref={mapContainerRef}
              style={{
                width: "100%",
                height: "100%",
                minHeight: 700,
              }}
            />
          </div>

          {/* RIGHT: BARANGAY BREAKDOWN TABLE */}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                padding: "14px 18px",
                borderBottom: `1px solid ${panelBorder}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 800,
                  color: headingColor,
                }}
              >
                Barangay Breakdown ({filteredBarangays.length})
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{
                  width: 195,
                  padding: "7px 12px",
                  fontSize: 12.5,
                  fontWeight: 600,
                  borderRadius: 6,
                  border: isDark ? "1px solid #3f4147" : "1px solid #cbd5e1",
                  color: headingColor,
                  background: isDark ? "#1e1f22" : "#ffffff",
                }}
              >
                <option value="ALL">Filter Status (All)</option>
                <option value="high">High Tax Gap</option>
                <option value="gap">Tax Gap</option>
                <option value="none">No Tax Gap</option>
                <option value="noData">No Data</option>
              </select>
            </div>

            <div style={{ overflowX: "auto", flex: 1 }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: 12.5,
                }}
              >
                <thead>
                  <tr>
                    <th style={getThStyle(isDark)}>BARANGAY</th>
                    <th style={getThStyle(isDark)}>TAX GAP</th>
                    <th style={getThStyle(isDark)}>PERFORMANCE</th>
                    <th style={getThStyle(isDark)}>COLLECTED</th>
                    <th style={{ ...getThStyle(isDark), textAlign: "center" }}>
                      STATUS
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBarangays.map((item) => {
                    const statusColor = COLORS[item.status];
                    const isSelected = selectedKey === item.key;
                    const tdBase = getTdStyle(isDark);
                    return (
                      <tr
                        key={item.key}
                        onClick={() => handleFocusBarangay(item)}
                        style={{
                          cursor: "pointer",
                          background: isSelected
                            ? isDark
                              ? "rgba(88, 101, 242, 0.22)"
                              : "#eff6ff"
                            : "transparent",
                        }}
                      >
                        <td
                          style={{
                            ...tdBase,
                            fontWeight: 700,
                            color: isSelected
                              ? isDark
                                ? "#c9cdfb"
                                : "#1d4ed8"
                              : headingColor,
                          }}
                        >
                          {item.name}
                        </td>
                        <td
                          style={{
                            ...tdBase,
                            fontWeight: 700,
                            color: isDark
                              ? statusColor.darkText
                              : statusColor.text,
                          }}
                        >
                          {formatMoney(item.actualGap)}
                        </td>
                        <td
                          style={{
                            ...tdBase,
                            color: subTextColor,
                            fontWeight: 600,
                          }}
                        >
                          {item.performance !== null &&
                          item.performance !== undefined
                            ? `${Math.round(item.performance)}%`
                            : "N/A"}
                        </td>
                        <td
                          style={{
                            ...tdBase,
                            color: isDark ? "#dbdee1" : "#1e293b",
                            fontWeight: 600,
                          }}
                        >
                          {formatMoney(item.actualCollected)}
                        </td>
                        <td style={{ ...tdBase, textAlign: "center" }}>
                          <span
                            style={{
                              display: "inline-block",
                              padding: "4px 8px",
                              borderRadius: 6,
                              background: isDark
                                ? statusColor.darkBadge
                                : statusColor.badge,
                              color: isDark
                                ? statusColor.darkText
                                : statusColor.text,
                              fontSize: 10,
                              fontWeight: 800,
                              lineHeight: 1.15,
                              textAlign: "center",
                              maxWidth: 72,
                              whiteSpace: "normal",
                            }}
                          >
                            {statusColor.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function OverviewCard({
  isDark,
  title,
  value,
  lightSurface = "#ffffff",
  darkSurface = "#383a40",
  valueColor = "#0f172a",
  borderColor = "#cbd5e1",
  coverColor = "#93c5fd",
  subtitle,
  hoverDescription,
}) {
  return (
    <div
      className="metric metric-hover-card"
      style={{
        background: isDark ? darkSurface : lightSurface,
        border: `1.5px solid ${borderColor}`,
        borderRadius: 12,
        padding: "16px 18px",
        minHeight: 128,
        cursor: "help",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 8,
        }}
      >
        <span
          style={{
            color: isDark ? "#dbdee1" : "#334155",
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          {title}
        </span>
        <span
          style={{
            color: isDark ? "#949ba4" : "#475569",
            fontSize: 11,
          }}
        >
          ▲
        </span>
      </div>

      <div
        style={{
          color: valueColor,
          fontSize: 25,
          fontWeight: 800,
          lineHeight: 1.2,
        }}
      >
        {value}
      </div>

      <div
        style={{
          color: isDark ? "#b5bac1" : "#475569",
          fontSize: 12.5,
          fontWeight: 600,
          marginTop: 6,
          lineHeight: 1.4,
        }}
      >
        {subtitle}
      </div>

      {/* PASTEL HOVER COVER */}
      <div
        className="metric-cover"
        style={{
          background: coverColor,
          color: "#1e1f22",
        }}
      >
        <div
          className="metric-cover-title"
          style={{ color: "#1e1f22", fontWeight: 800 }}
        >
          {title}
        </div>
        <div
          className="metric-cover-text"
          style={{ color: "#2b2d31", fontWeight: 600 }}
        >
          {hoverDescription || subtitle}
        </div>
      </div>
    </div>
  );
}

function Legend({ isDark }) {
  const items = [
    {
      key: "none",
      title: "No Tax Gap",
      description: "No recorded tax gap in the current prediction data.",
    },
    {
      key: "gap",
      title: "Tax Gap",
      description: "A recorded tax gap of up to ₱2M.",
    },
    {
      key: "high",
      title: "High Tax Gap",
      description:
        "A recorded tax gap above ₱2M that needs closer attention.",
    },
    {
      key: "noData",
      title: "No Data",
      description:
        "No prediction data is currently available for this barangay.",
    },
  ];

  return (
    <div
      style={{
        display: "flex",
        gap: 6,
        flexWrap: "wrap",
        padding: "6px 10px",
        border: isDark ? "1px solid #3f4147" : "1px solid #e2e8f0",
        borderRadius: 8,
        background: isDark ? "#2b2d31" : "#f8fafc",
      }}
    >
      {items.map((item) => {
        const color = COLORS[item.key];
        return (
          <div key={item.key} className="legend-hover" tabIndex={0}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                background: color.fill,
                border: `1px solid ${color.border}`,
                display: "inline-block",
              }}
            />
            <span
              style={{
                fontWeight: 700,
                fontSize: 12,
                color: isDark ? "#f2f3f5" : "#0f172a",
              }}
            >
              {item.title}
            </span>
            <div
              className="legend-cover"
              style={{ background: color.fill, color: "#1e1f22" }}
            >
              <div
                className="metric-cover-title"
                style={{ color: "#1e1f22", fontWeight: 800 }}
              >
                {item.title}
              </div>
              <div
                className="metric-cover-text"
                style={{ color: "#2b2d31", fontWeight: 600 }}
              >
                {item.description}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const getThStyle = (isDark) => ({
  padding: "10px 12px",
  textAlign: "left",
  fontSize: 11,
  fontWeight: 800,
  color: isDark ? "#b5bac1" : "#334155",
  background: isDark ? "#2b2d31" : "#f8fafc",
  borderBottom: isDark ? "1px solid #3f4147" : "1px solid #e2e8f0",
  whiteSpace: "nowrap",
});

const getTdStyle = (isDark) => ({
  padding: "10px 12px",
  fontSize: 12,
  color: isDark ? "#dbdee1" : "#1e293b",
  borderBottom: isDark ? "1px solid #3f4147" : "1px solid #f1f5f9",
  whiteSpace: "nowrap",
});

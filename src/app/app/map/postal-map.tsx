"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  findMapPostOffice,
  projectPostOffices,
  SCHEMATIC_HEIGHT,
  SCHEMATIC_WIDTH,
  type MapPostOffice,
  type MapTransitRoute,
} from "@/lib/mail-map";
import { appPath } from "@/lib/app-path";
import {
  MAP_BASEMAP_ATTRIBUTION,
  MAP_BASEMAP_STYLE_URL,
} from "@/lib/map-basemap";
import type {
  ErrorEvent,
  Map as MapLibreMap,
  MapLayerMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

type BasemapState = "loading" | "ready" | "fallback";

const LINE_LAYERS = ["transit-on-the-way", "transit-arrived"] as const;
const POINT_LAYERS = ["transit-point-on-the-way", "transit-point-arrived"] as const;

function shanghaiTime(value: string) {
  return new Date(value).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
}

function letterIdFrom(event: MapLayerMouseEvent) {
  const letterId = event.features?.[0]?.properties?.letterId;
  return typeof letterId === "string" && letterId ? letterId : undefined;
}

export function PostalMap({
  offices,
  routes,
}: {
  offices: MapPostOffice[];
  routes: MapTransitRoute[];
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [basemap, setBasemap] = useState<BasemapState>("loading");

  useEffect(() => {
    const container = mapRef.current;
    if (!container || offices.length === 0) return;

    let cancelled = false;
    let map: MapLibreMap | undefined;
    let timer = 0;
    let settled = false;

    const settle = (next: BasemapState) => {
      if (cancelled || settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (next !== "ready") {
        map?.remove();
        map = undefined;
      }
      setBasemap(next);
    };

    void (async () => {
      try {
        const maplibre = await import("maplibre-gl");
        if (cancelled) return;
        // Turbopack rewrites import.meta.url, so the library's default worker
        // URL 404s. Serve the matching worker copied from this install.
        maplibre.setWorkerUrl(appPath("/vendor/maplibre-gl-worker.mjs"));

        map = new maplibre.Map({
          container,
          style: MAP_BASEMAP_STYLE_URL,
          center: [108.5, 34.2],
          zoom: 3.2,
          attributionControl: {
            compact: false,
            customAttribution:
              "© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors",
          },
        });
        map.addControl(
          new maplibre.NavigationControl({ showCompass: false }),
          "top-right",
        );

        timer = window.setTimeout(() => settle("fallback"), 8000);
        map.on("error", (event: ErrorEvent) => {
          if (settled || cancelled) return;
          const message =
            event.error instanceof Error
              ? event.error.message
              : String(event.error ?? "");
          // Tile hiccups keep the basemap. A style that never loads hits the timeout.
          if (/style|ajaxError/i.test(message) && /fail|error/i.test(message)) {
            settle("fallback");
          }
        });

        map.on("load", () => {
          if (cancelled || settled || !map) return;
          drawTransit(map, offices, routes);
          const bounds = new maplibre.LngLatBounds();
          for (const office of offices) {
            bounds.extend([office.longitude, office.latitude]);
          }
          map.fitBounds(bounds, { padding: 56, maxZoom: 5, duration: 0 });
          for (const office of offices) {
            const element = document.createElement("div");
            element.className =
              "pointer-events-none inline-flex items-center gap-1 rounded-full border border-[#d7c3a4] bg-[#fffaf0]/95 px-2 py-1 text-xs font-medium text-[#2f241b] shadow-sm";
            element.dataset.postOffice = office.id;
            const dot = document.createElement("span");
            dot.className = "h-2.5 w-2.5 rounded-full bg-[#6f432a]";
            element.appendChild(dot);
            element.appendChild(document.createTextNode(office.cityName));
            element.title = `${office.cityName} · ${office.name}`;
            element.setAttribute(
              "aria-label",
              `${office.cityName} ${office.name}`,
            );
            new maplibre.Marker({ element, anchor: "center" })
              .setLngLat([office.longitude, office.latitude])
              .addTo(map);
          }
          const openLetter = (event: MapLayerMouseEvent) => {
            const letterId = letterIdFrom(event);
            if (letterId) router.push(`/app/letters/${letterId}`);
          };
          for (const layerId of [...LINE_LAYERS, ...POINT_LAYERS]) {
            map.on("click", layerId, openLetter);
            map.on("mouseenter", layerId, () => {
              map?.getCanvas().style.setProperty("cursor", "pointer");
            });
            map.on("mouseleave", layerId, () => {
              map?.getCanvas().style.removeProperty("cursor");
            });
          }
          map.resize();
          settle("ready");
        });
      } catch {
        settle("fallback");
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      map?.remove();
    };
  }, [offices, routes, router]);

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section
        className="overflow-hidden rounded-[2rem] border border-[#d7c3a4] bg-[#efe4d2]"
        aria-label="邮路地图"
      >
        <div className="relative h-[32rem]">
          <div ref={mapRef} className="h-full w-full" />
          {basemap === "ready" ? null : (
            <SchematicMap offices={offices} routes={routes} />
          )}
        </div>
        <p className="border-t border-[#d7c3a4] px-4 py-3 text-xs leading-5 text-[#6f5a43]">
          {basemap === "ready"
            ? MAP_BASEMAP_ATTRIBUTION
            : `示意图使用仓库里的固定邮局坐标。${MAP_BASEMAP_ATTRIBUTION}`}
        </p>
      </section>
      <TransitList routes={routes} offices={offices} />
    </div>
  );
}

function drawTransit(
  map: MapLibreMap,
  offices: MapPostOffice[],
  routes: MapTransitRoute[],
) {
  const lines = [];
  const points = [];

  for (const route of routes) {
    const from = findMapPostOffice(offices, route.senderPostOfficeId);
    const to = findMapPostOffice(offices, route.recipientPostOfficeId);
    if (!from || !to) continue;
    const properties = { letterId: route.letterId, phase: route.phase };
    if (
      from.latitude === to.latitude &&
      from.longitude === to.longitude
    ) {
      points.push({
        type: "Feature",
        properties,
        geometry: {
          type: "Point",
          coordinates: [from.longitude, from.latitude],
        },
      });
      continue;
    }
    lines.push({
      type: "Feature",
      properties,
      geometry: {
        type: "LineString",
        coordinates: [
          [from.longitude, from.latitude],
          [to.longitude, to.latitude],
        ],
      },
    });
  }

  map.addSource("transit-lines", {
    type: "geojson",
    data: { type: "FeatureCollection", features: lines },
  });
  map.addSource("transit-points", {
    type: "geojson",
    data: { type: "FeatureCollection", features: points },
  });
  map.addLayer({
    id: "transit-on-the-way",
    type: "line",
    source: "transit-lines",
    filter: ["==", ["get", "phase"], "on_the_way"],
    paint: {
      "line-color": "#b56a2b",
      "line-width": 3,
      "line-dasharray": [1.4, 1.2],
    },
  });
  map.addLayer({
    id: "transit-arrived",
    type: "line",
    source: "transit-lines",
    filter: ["==", ["get", "phase"], "arrived"],
    paint: { "line-color": "#2f6b4f", "line-width": 3 },
  });
  map.addLayer({
    id: "transit-point-on-the-way",
    type: "circle",
    source: "transit-points",
    filter: ["==", ["get", "phase"], "on_the_way"],
    paint: {
      "circle-color": "#b56a2b",
      "circle-radius": 14,
      "circle-opacity": 0.35,
      "circle-stroke-color": "#b56a2b",
      "circle-stroke-width": 2,
    },
  });
  map.addLayer({
    id: "transit-point-arrived",
    type: "circle",
    source: "transit-points",
    filter: ["==", ["get", "phase"], "arrived"],
    paint: {
      "circle-color": "#2f6b4f",
      "circle-radius": 14,
      "circle-opacity": 0.35,
      "circle-stroke-color": "#2f6b4f",
      "circle-stroke-width": 2,
    },
  });
}

function SchematicMap({
  offices,
  routes,
}: {
  offices: MapPostOffice[];
  routes: MapTransitRoute[];
}) {
  const projected = projectPostOffices(offices);
  const byId = new Map(projected.map((office) => [office.id, office]));
  const labelOffsets = new Map<string, number>();

  return (
    <div className="schematic absolute inset-0 z-10 bg-[#efe4d2]">
      <svg
        viewBox={`0 0 ${SCHEMATIC_WIDTH} ${SCHEMATIC_HEIGHT}`}
        className="h-full w-full"
        role="img"
        aria-label="邮局示意图"
      >
        <rect width={SCHEMATIC_WIDTH} height={SCHEMATIC_HEIGHT} fill="#efe4d2" />
        {Array.from({ length: 7 }, (_, index) => (
          <line
            key={`v-${index}`}
            x1={80 + index * 110}
            y1={24}
            x2={80 + index * 110}
            y2={SCHEMATIC_HEIGHT - 24}
            stroke="#e2d2b6"
            strokeWidth={1}
          />
        ))}
        {routes.map((route) => {
          const from = byId.get(route.senderPostOfficeId);
          const to = byId.get(route.recipientPostOfficeId);
          if (!from || !to) return null;
          const color = route.phase === "arrived" ? "#2f6b4f" : "#b56a2b";
          if (from.id === to.id) {
            return (
              <circle
                key={route.letterId}
                cx={from.x}
                cy={from.y}
                r={26}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeDasharray={route.phase === "on_the_way" ? "6 5" : undefined}
              />
            );
          }
          return (
            <line
              key={route.letterId}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={color}
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray={route.phase === "on_the_way" ? "8 6" : undefined}
            />
          );
        })}
        {projected.map((office) => (
          <g key={office.id}>
            <circle cx={office.x} cy={office.y} r={7} fill="#6f432a" />
            <circle
              cx={office.x}
              cy={office.y}
              r={12}
              fill="none"
              stroke="#6f432a"
              strokeOpacity={0.35}
            />
          </g>
        ))}
      </svg>
      {projected.map((office) => (
        <span
          key={office.id}
          data-post-office={office.id}
          className="absolute -translate-x-1/2 translate-y-2 text-center text-xs font-medium text-[#2f241b]"
          style={{
            left: `${(office.x / SCHEMATIC_WIDTH) * 100}%`,
            top: `${(office.y / SCHEMATIC_HEIGHT) * 100}%`,
          }}
        >
          {office.cityName}
          <span className="block font-normal text-[#6f5a43]">{office.name}</span>
        </span>
      ))}
      {routes.map((route) => {
        const from = byId.get(route.senderPostOfficeId);
        const to = byId.get(route.recipientPostOfficeId);
        if (!from || !to) return null;
        const key = `${from.id}:${to.id}`;
        const offset = labelOffsets.get(key) ?? 0;
        labelOffsets.set(key, offset + 1);
        const left = ((from.x + to.x) / 2 / SCHEMATIC_WIDTH) * 100;
        const top =
          ((from.y + to.y) / 2 / SCHEMATIC_HEIGHT) * 100 - (from.id === to.id ? 8 : 0);
        return (
          <Link
            key={route.letterId}
            href={`/app/letters/${route.letterId}`}
            data-letter-id={route.letterId}
            data-phase={route.phase}
            className="absolute -translate-x-1/2 -translate-y-full rounded-full border border-[#d7c3a4] bg-[#fffaf0]/95 px-2 py-0.5 text-[11px] text-[#2f241b] shadow-sm hover:border-[#8a6a45]"
            style={{ left: `${left}%`, top: `calc(${top}% - ${offset * 18}px)` }}
          >
            {route.phaseLabel}
          </Link>
        );
      })}
    </div>
  );
}

function TransitList({
  routes,
  offices,
}: {
  routes: MapTransitRoute[];
  offices: MapPostOffice[];
}) {
  return (
    <aside className="rounded-[2rem] border border-[#d7c3a4] bg-[#fffaf0] p-6">
      <h2 className="text-xl font-semibold">运输状态</h2>
      {routes.length === 0 ? (
        <p className="mt-4 leading-7 text-[#6f5a43]">
          眼下没有还在路上或已到达、尚未拆阅的信。
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {routes.map((route) => (
            <li key={route.letterId}>
              <Link
                href={`/app/letters/${route.letterId}`}
                data-letter-id={route.letterId}
                data-phase={route.phase}
                className="block rounded-2xl border border-[#dec9a8] bg-white/70 p-4 transition hover:-translate-y-0.5 hover:border-[#8a6a45]"
              >
                <p className="text-sm text-[#8a6a45]">
                  {route.phaseLabel} · {route.directionLabel}
                </p>
                <p className="mt-1 font-medium">
                  {route.senderCityName} · {route.senderPostOfficeName} →{" "}
                  {route.recipientCityName} · {route.recipientPostOfficeName}
                </p>
                {route.phase === "on_the_way" && route.deliveredAt ? (
                  <p className="mt-2 text-sm text-[#6f5a43]">
                    预计 {shanghaiTime(route.deliveredAt)} 到达（上海时区）
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-[#2f6b4f]">已到达，可以去拆阅。</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <h2 className="mt-8 text-sm font-medium tracking-[0.2em] text-[#8a6a45]">
        邮局
      </h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {offices.map((office) => (
          <li
            key={office.id}
            data-post-office={office.id}
            className="rounded-full border border-[#dec9a8] px-3 py-1 text-xs text-[#5d4329]"
          >
            {office.cityName} · {office.name}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-5 text-[#8a6a45]">
        虚线是还在路上，实线是已到达。点击进入这封信，地图上不放正文。
      </p>
    </aside>
  );
}

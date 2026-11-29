import { describe, expect, it } from "vitest";
import { calculateDeliveryWindow, haversineDistanceKm, scheduleDelivery } from "./delivery";

describe("haversineDistanceKm", () => {
  it("calculates the distance between Shenzhen and Chengdu", () => {
    const distance = haversineDistanceKm(
      { latitude: 22.5431, longitude: 114.0579 },
      { latitude: 30.5728, longitude: 104.0668 },
    );

    expect(distance).toBeGreaterThan(1300);
    expect(distance).toBeLessThan(1400);
  });
});

describe("calculateDeliveryWindow", () => {
  it("keeps same-city letters slow but not instant", () => {
    const result = calculateDeliveryWindow({ distanceKm: 8 });

    expect(result.minMinutes).toBe(10);
    expect(result.maxMinutes).toBe(60);
    expect(result.label).toBe("同城邮路");
  });

  it("uses a longer window for cross-province letters", () => {
    const result = calculateDeliveryWindow({ distanceKm: 1350 });

    expect(result.minMinutes).toBe(6 * 60);
    expect(result.maxMinutes).toBe(24 * 60);
    expect(result.label).toBe("跨省邮路");
  });
});


describe("scheduleDelivery", () => {
  it("uses the window midpoint for a cross-province Shenzhen–Chengdu letter", () => {
    const sentAt = new Date("2026-11-29T00:00:00.000Z");
    const result = scheduleDelivery({
      from: { latitude: 22.5431, longitude: 114.0579 },
      to: { latitude: 30.5728, longitude: 104.0668 },
      sentAt,
    });

    expect(result.window.label).toBe("跨省邮路");
    expect(result.distanceKm).toBeGreaterThan(1300);
    expect(result.distanceKm).toBeLessThan(1400);
    const delayMinutes = (result.deliveredAt.getTime() - sentAt.getTime()) / 60000;
    expect(delayMinutes).toBe(15 * 60);
    expect(delayMinutes).toBeGreaterThanOrEqual(result.window.minMinutes);
    expect(delayMinutes).toBeLessThanOrEqual(result.window.maxMinutes);
  });

  it("keeps same-city letters inside the 10–60 minute window", () => {
    const sentAt = new Date("2026-11-29T00:00:00.000Z");
    const result = scheduleDelivery({
      from: { latitude: 22.5431, longitude: 114.0579 },
      to: { latitude: 22.5431, longitude: 114.0579 },
      sentAt,
    });

    expect(result.window.label).toBe("同城邮路");
    const delayMinutes = (result.deliveredAt.getTime() - sentAt.getTime()) / 60000;
    expect(delayMinutes).toBe(35);
    expect(delayMinutes).toBeGreaterThanOrEqual(10);
    expect(delayMinutes).toBeLessThanOrEqual(60);
  });

  it("falls back to the same-city window when a post office is missing", () => {
    const sentAt = new Date("2026-11-29T00:00:00.000Z");
    const result = scheduleDelivery({ from: undefined, to: undefined, sentAt });

    expect(result.distanceKm).toBeNull();
    expect(result.window.label).toBe("同城邮路");
    expect((result.deliveredAt.getTime() - sentAt.getTime()) / 60000).toBe(35);
  });
});

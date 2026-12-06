import { describe, expect, it } from "vitest";
import { validateProfileSelection } from "./profile";
import {
  cityOptions,
  postOfficesForCity,
  selectedPostOfficeIdForCity,
  type CityOption,
} from "./cities";

const citiesWithSeveralOffices: CityOption[] = [
  {
    id: "city-a",
    name: "甲市",
    country: "测试",
    latitude: 0,
    longitude: 0,
    postOffices: [
      { id: "a-default", name: "甲市默认邮局", latitude: 0, longitude: 0 },
      { id: "a-other", name: "甲市第二邮局", latitude: 0, longitude: 0 },
    ],
  },
  {
    id: "city-b",
    name: "乙市",
    country: "测试",
    latitude: 1,
    longitude: 1,
    postOffices: [
      { id: "b-default", name: "乙市默认邮局", latitude: 1, longitude: 1 },
      { id: "b-other", name: "乙市第二邮局", latitude: 1, longitude: 1 },
    ],
  },
];

describe("postOfficesForCity", () => {
  it("lists only the post offices that belong to the selected city", () => {
    for (const city of cityOptions) {
      const ids = postOfficesForCity(city.id).map((office) => office.id);
      expect(ids).toEqual(city.postOffices.map((office) => office.id));
      expect(ids.length).toBeGreaterThan(0);
    }

    expect(postOfficesForCity("shenzhen").map((office) => office.id)).not.toContain(
      "chengdu-central",
    );
  });

  it("returns no post offices for an unknown city", () => {
    expect(postOfficesForCity("nowhere")).toEqual([]);
  });
});

describe("selectedPostOfficeIdForCity", () => {
  it("keeps the current post office when it belongs to the newly selected city", () => {
    expect(
      selectedPostOfficeIdForCity("city-a", "a-other", citiesWithSeveralOffices),
    ).toBe("a-other");
  });

  it("falls back to the city's first post office when the current one belongs elsewhere", () => {
    expect(
      selectedPostOfficeIdForCity("city-b", "a-other", citiesWithSeveralOffices),
    ).toBe("b-default");
    expect(postOfficesForCity("city-b", citiesWithSeveralOffices).map((office) => office.id)).toEqual([
      "b-default",
      "b-other",
    ]);
  });

  it("uses the real city's first post office after a cross-city switch", () => {
    expect(selectedPostOfficeIdForCity("chengdu", "shenzhen-central")).toBe(
      "chengdu-central",
    );
    expect(selectedPostOfficeIdForCity("beijing", "chengdu-central")).toBe(
      "beijing-central",
    );
  });

  it("returns undefined when the city has no post office to select", () => {
    expect(selectedPostOfficeIdForCity("nowhere", "shenzhen-central")).toBeUndefined();
  });

  it("still satisfies profile validation, and a mismatched pair still fails", () => {
    const cityId = "shanghai";
    const postOfficeId = selectedPostOfficeIdForCity(cityId, "guangzhou-central");

    expect(
      validateProfileSelection({
        cityId,
        postOfficeId: postOfficeId ?? "",
        cities: cityOptions,
      }),
    ).toEqual({ ok: true });

    expect(
      validateProfileSelection({
        cityId: "shanghai",
        postOfficeId: "guangzhou-central",
        cities: cityOptions,
      }),
    ).toEqual({ ok: false, error: "请选择该城市下的邮政局" });
  });
});

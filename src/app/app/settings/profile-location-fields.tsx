"use client";

import { useState } from "react";
import {
  cityOptions,
  postOfficesForCity,
  selectedPostOfficeIdForCity,
} from "@/lib/cities";

export function ProfileLocationFields({
  initialCityId,
  initialPostOfficeId,
}: {
  initialCityId: string;
  initialPostOfficeId: string;
}) {
  const [cityId, setCityId] = useState(initialCityId);
  const [postOfficeId, setPostOfficeId] = useState(
    () => selectedPostOfficeIdForCity(initialCityId, initialPostOfficeId) ?? "",
  );
  const postOffices = postOfficesForCity(cityId);

  function handleCityChange(nextCityId: string) {
    setCityId(nextCityId);
    setPostOfficeId(selectedPostOfficeIdForCity(nextCityId, postOfficeId) ?? "");
  }

  return (
    <>
      <label className="block">
        <span className="text-sm font-medium text-[#5d4329]">常驻城市</span>
        <select
          name="cityId"
          value={cityId}
          onChange={(event) => handleCityChange(event.target.value)}
          className="mt-2 w-full rounded-2xl border border-[#d7c3a4] bg-white/80 px-4 py-3 outline-none transition focus:border-[#8a6a45]"
        >
          {cityOptions.map((city) => (
            <option key={city.id} value={city.id}>
              {city.country} · {city.name}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className="text-sm font-medium text-[#5d4329]">默认邮政局</span>
        <select
          name="postOfficeId"
          value={postOfficeId}
          onChange={(event) => setPostOfficeId(event.target.value)}
          className="mt-2 w-full rounded-2xl border border-[#d7c3a4] bg-white/80 px-4 py-3 outline-none transition focus:border-[#8a6a45]"
        >
          {postOffices.map((postOffice) => (
            <option key={postOffice.id} value={postOffice.id}>
              {postOffice.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

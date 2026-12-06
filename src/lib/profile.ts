export type CityWithPostOffices = {
  id: string;
  name: string;
  postOffices: Array<{
    id: string;
    name: string;
  }>;
};

/**
 * Login form `maxLength`, the settings nickname check, and a viewer's
 * contact note share this limit. Count is UTF-16 code units (`string.length`).
 */
export const DISPLAY_NAME_MAX_LENGTH = 24;

export type DisplayNameResult =
  | { ok: true; name: string }
  | { ok: false; error: string };

/** Same rule as login: trim, require a name, reject anything longer than 24 characters. */
export function validateDisplayName(raw: string): DisplayNameResult {
  const name = raw.trim();

  if (!name) {
    return { ok: false, error: "昵称不能为空。" };
  }

  if (name.length > DISPLAY_NAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `昵称不能超过 ${DISPLAY_NAME_MAX_LENGTH} 个字。`,
    };
  }

  return { ok: true, name };
}

export type ProfileSelectionResult =
  | { ok: true }
  | { ok: false; error: string };

export function validateProfileSelection({
  cityId,
  postOfficeId,
  cities,
}: {
  cityId: string;
  postOfficeId: string;
  cities: CityWithPostOffices[];
}): ProfileSelectionResult {
  const city = cities.find((item) => item.id === cityId);

  if (!city) {
    return { ok: false, error: "请选择常驻城市" };
  }

  const postOfficeBelongsToCity = city.postOffices.some(
    (postOffice) => postOffice.id === postOfficeId,
  );

  if (!postOfficeBelongsToCity) {
    return { ok: false, error: "请选择该城市下的邮政局" };
  }

  return { ok: true };
}

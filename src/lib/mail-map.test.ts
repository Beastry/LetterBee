import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cityOptions } from "./cities";
import {
  claimInvitation,
  createInvitationWithLetter,
  listMailboxLetters,
  loadMailStore,
  markMailLetterOpened,
  registerMailUser,
} from "./mail-store";
import { MAP_BASEMAP_STYLE_URL } from "./map-basemap";
import {
  findMapPostOffice,
  listMapPostOffices,
  mapTransitRoutes,
  projectPostOffices,
  type MapTransitLetter,
} from "./mail-map";

describe("listMapPostOffices", () => {
  it("lists every resident post office at the coordinates in cityOptions", () => {
    const offices = listMapPostOffices();

    expect(offices.map((office) => office.cityId)).toEqual([
      "shenzhen",
      "chengdu",
      "beijing",
      "shanghai",
      "guangzhou",
    ]);

    for (const city of cityOptions) {
      for (const office of city.postOffices) {
        expect(offices).toContainEqual({
          id: office.id,
          name: office.name,
          cityId: city.id,
          cityName: city.name,
          latitude: office.latitude,
          longitude: office.longitude,
        });
      }
    }
  });
});

describe("mapTransitRoutes", () => {
  const now = new Date("2026-11-29T00:00:00.000Z");
  const secret = "私信正文-勿上地图";

  function letter(
    overrides: Partial<MapTransitLetter> & Record<string, unknown> = {},
  ): MapTransitLetter & Record<string, unknown> {
    return {
      id: "letter-1",
      senderId: "me",
      recipientId: "them",
      status: "IN_TRANSIT",
      senderPostOfficeId: "shenzhen-central",
      recipientPostOfficeId: "chengdu-central",
      deliveredAt: "2026-11-29T15:00:00.000Z",
      content: secret,
      document: { title: secret, media: "media://private-photo" },
      ...overrides,
    };
  }

  it("shows a letter still on the way between the sending and receiving post offices", () => {
    const routes = mapTransitRoutes([letter()], "me", now);

    expect(routes).toEqual([
      {
        letterId: "letter-1",
        phase: "on_the_way",
        phaseLabel: "还在路上",
        direction: "outbound",
        directionLabel: "寄出",
        senderPostOfficeId: "shenzhen-central",
        recipientPostOfficeId: "chengdu-central",
        senderPostOfficeName: "深圳中央邮政局",
        recipientPostOfficeName: "成都中央邮政局",
        senderCityName: "深圳",
        recipientCityName: "成都",
        deliveredAt: "2026-11-29T15:00:00.000Z",
      },
    ]);
    expect(JSON.stringify(routes)).not.toContain(secret);
    expect(JSON.stringify(routes)).not.toContain("media://");
  });

  it("marks the same route arrived once the clock passes deliveredAt", () => {
    const arrivedAt = new Date("2026-11-29T15:00:00.000Z");
    const routes = mapTransitRoutes([letter()], "them", arrivedAt);

    expect(routes[0]).toMatchObject({
      phase: "arrived",
      phaseLabel: "已到达",
      direction: "inbound",
      directionLabel: "来信",
    });
  });

  it("keeps a promoted DELIVERED letter visible as arrived and drops OPENED letters", () => {
    expect(
      mapTransitRoutes([letter({ status: "DELIVERED" })], "me", now)[0]?.phase,
    ).toBe("arrived");
    expect(
      mapTransitRoutes([letter({ status: "OPENED" })], "me", now),
    ).toEqual([]);
    expect(
      mapTransitRoutes([letter({ status: "PENDING_INVITE" })], "me", now),
    ).toEqual([]);
  });

  it("does not show another person's letter or invent a post office", () => {
    expect(mapTransitRoutes([letter()], "stranger", now)).toEqual([]);
    expect(
      mapTransitRoutes(
        [
          letter({
            senderPostOfficeId: "not-a-real-office",
          }),
        ],
        "me",
        now,
      ),
    ).toEqual([]);
    expect(
      mapTransitRoutes(
        [letter({ recipientPostOfficeId: undefined })],
        "me",
        now,
      ),
    ).toEqual([]);
  });
});

describe("projectPostOffices", () => {
  it("places Chengdu west of Shenzhen and Beijing north of Guangzhou", () => {
    const projected = projectPostOffices(listMapPostOffices());
    const byCity = Object.fromEntries(
      projected.map((office) => [office.cityId, office]),
    );

    expect(byCity.chengdu.x).toBeLessThan(byCity.shenzhen.x);
    expect(byCity.beijing.y).toBeLessThan(byCity.guangzhou.y);
    expect(byCity.shenzhen.latitude).toBe(22.5431);
    expect(byCity.chengdu.longitude).toBe(104.0668);
    expect(findMapPostOffice(projected, "shanghai-central")?.cityName).toBe(
      "上海",
    );
  });
});

describe("basemap", () => {
  it("points at the public OpenFreeMap style and does not embed a key", () => {
    const url = new URL(MAP_BASEMAP_STYLE_URL);

    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe("tiles.openfreemap.org");
    expect(url.pathname).toBe("/styles/liberty");
    expect(url.search).toBe("");
    expect(url.username).toBe("");
    expect(url.password).toBe("");
  });
});

describe("mailbox promotion on the map", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "zqc-map-test-"));
    vi.stubEnv("MAIL_DATA_DIR", directory);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(directory, { recursive: true, force: true });
  });

  it("follows the existing arrival promotion for a Shenzhen to Chengdu letter", async () => {
    const sentAt = new Date("2026-11-29T00:00:00.000Z");
    const sender = await registerMailUser({
      name: "深圳寄信人",
      postOfficeId: "shenzhen-central",
    });
    const recipient = await registerMailUser({
      name: "成都收信人",
      postOfficeId: "chengdu-central",
    });
    const stranger = await registerMailUser({
      name: "旁观者",
      postOfficeId: "beijing-central",
    });
    const invitation = await createInvitationWithLetter(sender, {
      recipientHintName: "成都收信人",
      content: "地图上看不见的正文",
      expiresInDays: 7,
    });
    await claimInvitation(invitation.token, recipient, "", "accept", sentAt);

    const senderRoutes = mapTransitRoutes(
      await listMailboxLetters(sender.id, sentAt),
      sender.id,
      sentAt,
    );
    expect(senderRoutes).toHaveLength(1);
    expect(senderRoutes[0]).toMatchObject({
      phase: "on_the_way",
      phaseLabel: "还在路上",
      direction: "outbound",
      senderPostOfficeId: "shenzhen-central",
      recipientPostOfficeId: "chengdu-central",
    });
    expect(JSON.stringify(senderRoutes)).not.toContain("地图上看不见的正文");

    const recipientRoutes = mapTransitRoutes(
      await listMailboxLetters(recipient.id, sentAt),
      recipient.id,
      sentAt,
    );
    expect(recipientRoutes[0]).toMatchObject({
      phase: "on_the_way",
      direction: "inbound",
    });
    expect(
      mapTransitRoutes(
        await listMailboxLetters(stranger.id, sentAt),
        stranger.id,
        sentAt,
      ),
    ).toEqual([]);

    const arrivedAt = new Date(Date.parse(senderRoutes[0].deliveredAt!) + 1000);
    const arrived = mapTransitRoutes(
      await listMailboxLetters(sender.id, arrivedAt),
      sender.id,
      arrivedAt,
    );
    expect(arrived[0]?.phase).toBe("arrived");
    expect(arrived[0]?.phaseLabel).toBe("已到达");
    expect((await loadMailStore()).letters[0]?.status).toBe("DELIVERED");

    await markMailLetterOpened(recipient.id, senderRoutes[0].letterId, arrivedAt);
    expect(
      mapTransitRoutes(
        await listMailboxLetters(sender.id, arrivedAt),
        sender.id,
        arrivedAt,
      ),
    ).toEqual([]);
  });
});

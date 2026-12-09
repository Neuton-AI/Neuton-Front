import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { countries, countryFlagUrl } from "../components/MeTab/CreateShopForm/countries";

const assignedCodes = `
  AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG
  BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI
  CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH
  ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ
  GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT
  JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS
  LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU
  MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG
  PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG
  SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK
  TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU
  WF WS YE YT ZA ZM ZW
`.trim().split(/\s+/);

it("covers the assigned ISO country and territory codes in English name order", () => {
  expect(countries.map(({ code }) => code).sort()).toEqual(assignedCodes);

  const names = countries.map(({ name }) => name);
  expect(names.every((name) => name.trim().length > 0)).toBe(true);
  expect(names).toEqual([...names].sort(new Intl.Collator("en").compare));
  expect(countries).toContainEqual({ code: "US", name: "United States" });
  expect(countries).toContainEqual({ code: "ES", name: "Spain" });
});

it("serves rectangular flags from the app with the upstream MIT notice", () => {
  for (const { code } of countries) {
    const src = countryFlagUrl(code);
    expect(src).toBe(`/flags/${code.toLowerCase()}.svg`);
    const svg = readFileSync(resolve("public", `.${src}`), "utf8");
    expect(svg).toMatch(/<svg\b[^>]*viewBox="0 0 640 480"/);
  }

  const license = readFileSync(resolve("public/flags/LICENSE"), "utf8");
  expect(license).toContain("The MIT License (MIT)");
  expect(license).toContain("Copyright (c) 2013 Panayiotis Lipiridis");
});

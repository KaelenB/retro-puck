import { describe, expect, test } from "vitest";
import {
  ordinal,
  signed,
  count,
  DASH,
  dateLabel,
  fractionPct,
  num,
  pct,
  percent,
  perGame,
  plusMinus,
  seasonLabel,
  svPct,
  toi,
  toiMinutes,
} from "./format";

describe("shared display formats", () => {
  test("missing values are an en dash everywhere", () => {
    for (const f of [count, toi, toiMinutes, svPct, num, plusMinus]) expect(f(null)).toBe(DASH);
    expect(percent(null)).toBe(DASH);
    expect(fractionPct(undefined)).toBe(DASH);
    expect(DASH).toBe("–");
  });

  test("counts are grouped", () => {
    expect(count(0)).toBe("0");
    expect(count(1234567)).toBe("1,234,567");
  });

  test("ice time is minutes:seconds, from seconds or NST decimal minutes", () => {
    expect(toi(1303)).toBe("21:43");
    expect(toi(59.6)).toBe("1:00");
    expect(toi(3812)).toBe("63:32");
    expect(toiMinutes(3910.05)).toBe("3910:03");
    expect(toiMinutes(18.5)).toBe("18:30");
  });

  test("save % and points % are three decimals without the leading zero", () => {
    expect(svPct(0.9118)).toBe(".912");
    expect(svPct(1)).toBe("1.000");
  });

  test("percentages have one decimal, with a sign only when asked", () => {
    expect(percent(52.34)).toBe("52.3");
    expect(percent(52.34, { sign: true })).toBe("52.3%");
    expect(percent(12.5, { digits: 0, sign: true })).toBe("13%");
    expect(fractionPct(0.5333)).toBe("53.3");
    expect(fractionPct(0.477, { sign: true })).toBe("47.7%");
    expect(pct(1, 8)).toBe("12.5");
    expect(pct(1, 0)).toBe(DASH);
  });

  test("rates and signed values", () => {
    expect(perGame(235, 82)).toBe("2.87");
    expect(perGame(3, 0)).toBe(DASH);
    expect(num(2.8666, 2)).toBe("2.87");
    expect(plusMinus(3)).toBe("+3");
    expect(plusMinus(-2)).toBe("-2");
    expect(plusMinus(0)).toBe("0");
  });

  test("dates are written out in UTC so a game date never slips a day", () => {
    expect(dateLabel("2024-11-02", "short")).toBe("Nov 2");
    expect(dateLabel("2024-11-02")).toBe("Nov 2, 2024");
    expect(dateLabel("2024-11-02", "long")).toBe("Saturday, November 2, 2024");
    expect(dateLabel("2024-11-02T23:00:00Z", "short")).toBe("Nov 2");
  });

  test("season labels", () => {
    expect(seasonLabel(19992000)).toBe("1999-00");
    expect(seasonLabel(20242025)).toBe("2024-25");
  });
});

test("signed rates and ordinals", () => {
  expect([signed(3.42, 1), signed(-0.123, 2), signed(-0.04, 1), signed(null, 1)]).toEqual([
    "+3.4",
    "-0.12",
    "0.0",
    DASH,
  ]);
  expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 111].map(ordinal)).toEqual([
    "1st",
    "2nd",
    "3rd",
    "4th",
    "11th",
    "12th",
    "13th",
    "21st",
    "102nd",
    "111th",
  ]);
});

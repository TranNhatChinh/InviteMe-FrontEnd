/** Vietnamese lunar calendar (UTC+7), after the astronomical algorithm published by Hồ Ngọc Đức. */
const RAD = Math.PI / 180;
const ZONE = 7;
const CAN = ["Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ", "Canh", "Tân", "Nhâm", "Quý"];
const CHI = ["Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi", "Thân", "Dậu", "Tuất", "Hợi"];

const julianDay = (year: number, month: number, day: number) =>
  Math.floor(Date.UTC(year, month - 1, day) / 86_400_000) + 2_440_588;

/** Local day of the k-th new moon after 1 January 1900. */
function newMoon(k: number) {
  const t = k / 1236.85;
  const [t2, t3] = [t * t, t * t * t];
  const mean =
    2415020.75933 +
    29.53058868 * k +
    0.0001178 * t2 -
    0.000000155 * t3 +
    0.00033 * Math.sin((166.56 + 132.87 * t - 0.009173 * t2) * RAD);
  const sun = (359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3) * RAD;
  const moon = (306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3) * RAD;
  const node = (21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3) * RAD;
  const correction =
    (0.1734 - 0.000393 * t) * Math.sin(sun) +
    0.0021 * Math.sin(2 * sun) -
    0.4068 * Math.sin(moon) +
    0.0161 * Math.sin(2 * moon) -
    0.0004 * Math.sin(3 * moon) +
    0.0104 * Math.sin(2 * node) -
    0.0051 * Math.sin(sun + moon) -
    0.0074 * Math.sin(sun - moon) +
    0.0004 * Math.sin(2 * node + sun) -
    0.0004 * Math.sin(2 * node - sun) -
    0.0006 * Math.sin(2 * node + moon) +
    0.001 * Math.sin(2 * node - moon) +
    0.0005 * Math.sin(2 * moon + sun);
  const delta = -0.000278 + 0.000265 * t + 0.000262 * t2;
  return Math.floor(mean + correction - delta + 0.5 + ZONE / 24);
}

/** Which twelfth of its yearly path the sun is in at the start of a local day. */
function sunSector(day: number) {
  const t = (day - 0.5 - ZONE / 24 - 2451545) / 36525;
  const t2 = t * t;
  const anomaly = (357.5291 + 35999.0503 * t - 0.0001559 * t2 - 0.00000048 * t * t2) * RAD;
  const longitude =
    280.46645 +
    36000.76983 * t +
    0.0003032 * t2 +
    (1.9146 - 0.004817 * t - 0.000014 * t2) * Math.sin(anomaly) +
    (0.019993 - 0.000101 * t) * Math.sin(2 * anomaly) +
    0.00029 * Math.sin(3 * anomaly);
  return Math.floor((((longitude % 360) + 360) % 360) / 30);
}

/** First day of the eleventh lunar month, the one holding the winter solstice. */
function month11(year: number) {
  const k = Math.floor((julianDay(year, 12, 31) - 2415021) / 29.530588853);
  const start = newMoon(k);
  return sunSector(start) >= 9 ? newMoon(k - 1) : start;
}

function leapOffset(a11: number) {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let index = 1;
  let sector = sunSector(newMoon(k + index));
  let last;
  do {
    last = sector;
    index += 1;
    sector = sunSector(newMoon(k + index));
  } while (sector !== last && index < 14);
  return index - 1;
}

export function toLunar(year: number, month: number, day: number) {
  const today = julianDay(year, month, day);
  const k = Math.floor((today - 2415021.076998695) / 29.530588853);
  let start = newMoon(k + 1);
  if (start > today) start = newMoon(k);
  let a11 = month11(year);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= start) {
    lunarYear = year;
    a11 = month11(year - 1);
  } else {
    lunarYear = year + 1;
    b11 = month11(year + 1);
  }
  const offset = Math.floor((start - a11) / 29);
  let lunarMonth = offset + 11;
  let leap = false;
  if (b11 - a11 > 365) {
    const leapAt = leapOffset(a11);
    if (offset >= leapAt) {
      lunarMonth = offset + 10;
      leap = offset === leapAt;
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && offset < 4) lunarYear -= 1;
  const name = `${CAN[(lunarYear + 6) % 10] ?? ""} ${CHI[(lunarYear + 8) % 12] ?? ""}`;
  return { day: today - start + 1, month: lunarMonth, year: lunarYear, leap, name };
}

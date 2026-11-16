import type { SFSymbol } from 'expo-symbols';

/**
 * Current Dearborn weather from the National Weather Service (api.weather.gov): free, no key,
 * public domain, fine for commercial use. Fixed city location, so nothing about the user is sent.
 * Dearborn sits between two weather stations about 10 miles away each: Detroit Metro to the southwest (KDTW) and
 * Coleman Young to the northeast (KDET). The temperature is the average of their latest readings (the two
 * bracket the city); with only one recent, that one; with neither, this hour's forecast for Dearborn's own
 * 2.5 km forecast grid (DTX 61,33, which api.weather.gov/points/42.3223,-83.1763 returns). The chip asks again
 * every few minutes (components/weather-chip.tsx).
 */
const STATIONS = ['KDTW', 'KDET'];
const HOURLY = 'https://api.weather.gov/gridpoints/DTX/61,33/forecast/hourly';
const TTL_MS = 5 * 60_000;
/** Stations report about hourly; older than this, the forecast is the better guess. */
const OBSERVED_MAX_AGE_MS = 90 * 60_000;
const HEADERS = { Accept: 'application/geo+json', 'User-Agent': 'ExploreDearborn (hello@exploredearborn.com)' };

export type Weather = { temp: number; summary: string; symbol: SFSymbol; isDay: boolean };

let cache: { at: number; value: Weather } | null = null;

/** NWS icon URLs name the condition (".../land/day/few?size=small"); map those to SF Symbols. */
function symbolFor(iconUrl: string, isDay: boolean): SFSymbol {
  const code = iconUrl.match(/\/(day|night)\/([a-z_]+)/)?.[2] ?? '';
  if (/tsra|thunder/.test(code)) return 'cloud.bolt.rain.fill';
  if (/blizzard|snow/.test(code)) return code.includes('rain') ? 'cloud.sleet.fill' : 'cloud.snow.fill';
  if (/fzra|sleet/.test(code)) return 'cloud.sleet.fill';
  if (/rain_showers|showers/.test(code)) return isDay ? 'cloud.sun.rain.fill' : 'cloud.moon.rain.fill';
  if (/rain/.test(code)) return 'cloud.rain.fill';
  if (/fog|haze|smoke|dust/.test(code)) return 'cloud.fog.fill';
  if (/wind/.test(code)) return 'wind';
  if (/ovc/.test(code)) return 'cloud.fill';
  if (/bkn|sct/.test(code)) return isDay ? 'cloud.sun.fill' : 'cloud.moon.fill';
  if (/hot/.test(code)) return 'thermometer.sun.fill';
  if (/cold/.test(code)) return 'thermometer.snowflake';
  return isDay ? 'sun.max.fill' : 'moon.stars.fill';
}

async function station(id: string, now: number): Promise<Weather | null> {
  const res = await fetch(`https://api.weather.gov/stations/${id}/observations/latest`, { headers: HEADERS });
  if (!res.ok) return null;
  const p = ((await res.json()) as { properties: { timestamp: string; temperature: { value: number | null }; textDescription: string; icon: string | null } }).properties;
  if (p.temperature.value === null || !p.icon || now - new Date(p.timestamp).getTime() > OBSERVED_MAX_AGE_MS) return null;
  const isDay = p.icon.includes('/day/');
  return { temp: Math.round((p.temperature.value * 9) / 5 + 32), summary: p.textDescription, isDay, symbol: symbolFor(p.icon, isDay) };
}

/** Both stations' latest readings, averaged; the sky (icon, words) from the first one that reported. */
async function observed(now: number): Promise<Weather | null> {
  const got = (await Promise.all(STATIONS.map((id) => station(id, now).catch(() => null)))).filter((w): w is Weather => !!w);
  if (!got.length) return null;
  return { ...got[0], temp: Math.round(got.reduce((sum, w) => sum + w.temp, 0) / got.length) };
}

async function forecast(now: number): Promise<Weather> {
  const res = await fetch(HOURLY, { headers: HEADERS });
  if (!res.ok) throw new Error(`Weather ${res.status}`);
  const json = (await res.json()) as {
    properties: { periods: { endTime: string; temperature: number; shortForecast: string; isDaytime: boolean; icon: string }[] };
  };
  const period = json.properties.periods.find((p) => new Date(p.endTime).getTime() > now) ?? json.properties.periods[0];
  return { temp: period.temperature, summary: period.shortForecast, isDay: period.isDaytime, symbol: symbolFor(period.icon, period.isDaytime) };
}

export async function getWeather(): Promise<Weather> {
  const now = Date.now();
  if (cache && now - cache.at < TTL_MS) return cache.value;
  const value = (await observed(now).catch(() => null)) ?? (await forecast(now));
  cache = { at: now, value };
  return value;
}

import type { SFSymbol } from 'expo-symbols';

/**
 * Current Dearborn weather from the National Weather Service (api.weather.gov): free, no key,
 * public domain, fine for commercial use. Fixed city location, so nothing about the user is sent.
 */
const HOURLY = 'https://api.weather.gov/gridpoints/DTX/61,33/forecast/hourly';
const TTL_MS = 15 * 60_000;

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

export async function getWeather(): Promise<Weather> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const res = await fetch(HOURLY, { headers: { Accept: 'application/geo+json', 'User-Agent': 'ExploreDearborn (hello@exploredearborn.com)' } });
  if (!res.ok) throw new Error(`Weather ${res.status}`);
  const json = (await res.json()) as {
    properties: { periods: { endTime: string; temperature: number; shortForecast: string; isDaytime: boolean; icon: string }[] };
  };
  const now = Date.now();
  const period = json.properties.periods.find((p) => new Date(p.endTime).getTime() > now) ?? json.properties.periods[0];
  const value = { temp: period.temperature, summary: period.shortForecast, isDay: period.isDaytime, symbol: symbolFor(period.icon, period.isDaytime) };
  cache = { at: now, value };
  return value;
}

// Design tokens for version 2 (docs/v2-spec/design/tokens.json). Colors only come from here.
export const tokens = {
  "fonts": {
    "en": {
      "body": "Inter",
      "display": "Space Grotesk"
    },
    "ar": {
      "body": "IBM Plex Sans Arabic",
      "display": "IBM Plex Sans Arabic",
      "lineHeightScale": 1.1
    }
  },
  "inkOnAccent": "#0B1020",
  "modes": {
    "light": {
      "bg": "#F4F5F9",
      "card": "#FFFFFF",
      "chip": "#ECEEF4",
      "line": "#E2E5EE",
      "line2": "#D4D8E3",
      "text": "#0B1020",
      "muted": "#586178",
      "soft": "#3A4256",
      "nav": "#5E677C",
      "teal": "#137A70",
      "pink": "#B0306E",
      "map": {
        "base": "#E9ECF2",
        "road": "#FFFFFF",
        "minor": "#D9DEE8",
        "river": "#B9D4F0",
        "park": "#CFE8D5"
      }
    },
    "dark": {
      "bg": "#0B1020",
      "card": "#151B2E",
      "chip": "#222B47",
      "line": "#222B47",
      "line2": "#2E3858",
      "text": "#F2F4FA",
      "muted": "#9AA3B8",
      "soft": "#C9CFDD",
      "nav": "#8790A8",
      "teal": "#3DD9C4",
      "pink": "#FF9CC8",
      "map": {
        "base": "#0E1426",
        "road": "#2A3558",
        "minor": "#1D2644",
        "river": "#16325A",
        "park": "#13261F"
      }
    }
  },
  "seasons": {
    "spring": {
      "window": "03-20/06-20",
      "accent": "#7BD389",
      "accentTextLight": "#2E7D43",
      "accentTextDark": "#7BD389"
    },
    "summer": {
      "window": "06-21/09-22",
      "accent": "#FFC145",
      "accentTextLight": "#8A5300",
      "accentTextDark": "#FFC145"
    },
    "fall": {
      "window": "09-23/12-20",
      "accent": "#FF8A3D",
      "accentTextLight": "#B4480E",
      "accentTextDark": "#FF8A3D"
    },
    "winter": {
      "window": "12-21/03-19",
      "accent": "#8CC8FF",
      "accentTextLight": "#1F5FA8",
      "accentTextDark": "#8CC8FF"
    }
  },
  "holidays": {
    "halloween": {
      "accent": "#FF8A3D",
      "accentTextLight": "#B4480E",
      "accentTextDark": "#FF8A3D"
    },
    "thanksgiving": {
      "accent": "#F2B279",
      "accentTextLight": "#8A3508",
      "accentTextDark": "#F2B279"
    },
    "christmas": {
      "accent": "#4FBF7F",
      "accentTextLight": "#1E6B43",
      "accentTextDark": "#4FBF7F"
    },
    "nye": {
      "accent": "#B8A4FF",
      "accentTextLight": "#5B3FC4",
      "accentTextDark": "#B8A4FF"
    },
    "ramadan": {
      "accent": "#FFC145",
      "accentTextLight": "#8A5300",
      "accentTextDark": "#FFC145"
    },
    "eid": {
      "accent": "#2EC4B6",
      "accentTextLight": "#137A70",
      "accentTextDark": "#2EC4B6"
    },
    "july4": {
      "accent": "#4D7CFE",
      "accentTextLight": "#2A55C9",
      "accentTextDark": "#8AA8FF"
    },
    "heritage": {
      "accent": "#7BD389",
      "accentTextLight": "#2E7D43",
      "accentTextDark": "#7BD389"
    }
  },
  "radius": {
    "chip": 999,
    "card": 20,
    "sheet": 28,
    "button": 14
  },
  "spacing": [
    4,
    8,
    12,
    16,
    20,
    24,
    32,
    40
  ],
  "minTarget": 44
} as const;

export type Mode = keyof typeof tokens.modes;
export type SeasonKey = keyof typeof tokens.seasons;
export type HolidayThemeKey = keyof typeof tokens.holidays;

// Per-tipster settings: the same data file as value_bets.tipster_settings (config/tipsters.json; flags described under "_settings").
// Server-side only (the tips routes and their tests): no browser bundle imports this module.
import config from "../../../config/tipsters.json" with { type: "json" };

const BY_KEY = new Map((config.tipsters || []).map((t) => [t.tipster_key, t]));

export const tipsterSetting = (key, name) => BY_KEY.get(String(key || ""))?.[name];
export const tipstersWith = (name) => [...BY_KEY.values()].filter((t) => t[name]).map((t) => t.tipster_key);

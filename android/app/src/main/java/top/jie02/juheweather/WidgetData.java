package top.jie02.juheweather;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.*;
import java.util.*;

/** Read Capacitor's existing cache without writing to it. Keep only one background snapshot. */
final class WidgetData {
    final long at;
    final List<Hours.Row> rows;

    private WidgetData(long at, List<Hours.Row> rows) {
        this.at = at;
        this.rows = rows;
    }

    private static SharedPreferences app(Context c) { return c.getSharedPreferences("CapacitorStorage", 0); }
    private static SharedPreferences snapshot(Context c) { return c.getSharedPreferences("hourly_widget", 0); }
    static void clear(Context c) { snapshot(c).edit().clear().apply(); }

    static Hours selected(Context c) {
        SharedPreferences p = app(c);
        try {
            JSONArray cities = new JSONArray(p.getString("cities", "[]"));
            JSONObject city = cities.optJSONObject(Integer.parseInt(p.getString("idx", "0")));
            if (city == null || city.optString("key").isEmpty() || city.optString("name").isEmpty()) return null;
            JSONObject enabled = new JSONObject(p.getString("settings", "{}")).optJSONObject("sources");
            return new Hours(city, enabled);
        } catch (JSONException | NumberFormatException | ClassCastException invalid) { return null; }
    }

    static WidgetData load(Context c, Hours city, long now) {
        WidgetData best = new WidgetData(0, Collections.emptyList());
        if (city == null) return best;
        try {
            JSONObject entry = new JSONObject(app(c).getString("cache", "{}")).optJSONObject(city.city.optString("key"));
            if (entry != null && entry.optLong("at") <= now) {
                JSONObject sources = entry.getJSONObject("sources");
                JSONArray values = new JSONArray();
                JSONArray fallback = new JSONArray();
                long latestFallback = 0;
                for (String id : city.ids) {
                    JSONObject source = sources.optJSONObject(id);
                    if (source == null) continue;
                    if (source.optBoolean("stale") || source.optBoolean("pending")) {
                        // Detached copy of Capacitor data, never written back to the App.
                        source.remove("stale");
                        source.remove("pending");
                        long sampleAt = source.optLong("sampleAt", entry.optLong("at"));
                        if (sampleAt <= now && !city.rows(new JSONArray().put(source), now).isEmpty()) {
                            latestFallback = Math.max(latestFallback, sampleAt);
                            fallback.put(source);
                        }
                    } else values.put(source);
                }
                List<Hours.Row> rows = city.rows(values, now);
                if (!rows.isEmpty()) best = new WidgetData(entry.optLong("at"), rows);
                else if (fallback.length() > 0) best = new WidgetData(latestFallback, city.rows(fallback, now));
            }
        } catch (JSONException | ClassCastException invalid) { /* Try the independent snapshot. */ }
        SharedPreferences bg = snapshot(c);
        long stamp = bg.getLong("at", 0);
        if (stamp > best.at && stamp <= now && city.url().equals(bg.getString("request", ""))) {
            try {
                List<Hours.Row> rows = city.rows(new JSONArray(bg.getString("hours", "[]")), now);
                if (!rows.isEmpty()) return new WidgetData(stamp, rows);
            } catch (JSONException invalid) { /* Keep valid foreground hours. */ }
        }
        return best;
    }

    static boolean save(Context c, Hours city, JSONArray sources, long now) throws JSONException {
        Hours current = selected(c);
        if (current == null || !current.url().equals(city.url()) || city.rows(sources, now).isEmpty()) return false;
        JSONArray compact = new JSONArray();
        for (int i = 0; i < sources.length(); i++) {
            JSONObject src = sources.optJSONObject(i);
            if (src != null && src.optBoolean("ok") && city.ids.contains(src.optString("id")))
                compact.put(new JSONObject(src, new String[]{"id", "ok", "hourly", "stale", "pending"}));
        }
        snapshot(c).edit().putString("request", city.url()).putLong("at", now)
                .putString("hours", compact.toString()).apply();
        return true;
    }
}

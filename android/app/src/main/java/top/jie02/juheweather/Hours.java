package top.jie02.juheweather;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** Same source order and hourly consensus as src/main.js. Times are local to the city. */
final class Hours {
    final JSONObject city;
    final ZoneOffset zone;
    final List<String> ids = new ArrayList<>();

    Hours(JSONObject city, JSONObject enabled) {
        this.city = city;
        int shift = city.optInt("shift", 28800);
        zone = ZoneOffset.ofTotalSeconds(shift >= -64800 && shift <= 64800 ? shift : 28800);
        for (String id : new String[]{"caiyun", "qweather", "moji", "apple", "accu"}) {
            if (enabled == null || enabled.optBoolean(id, true)) ids.add(id);
        }
    }

    String url() {
        StringBuilder result = new StringBuilder("https://weather-agg.vercel.app/api/forecast?only=");
        result.append(String.join(",", ids));
        for (String k : new String[]{"key", "name", "prov", "lat", "lon", "shift", "affiliation"}) {
            String value = k.equals("shift") ? String.valueOf(zone.getTotalSeconds()) : city.optString(k, "");
            try { result.append('&').append(k).append('=').append(URLEncoder.encode(value, "UTF-8")); }
            catch (UnsupportedEncodingException impossible) { throw new AssertionError(impossible); }
        }
        return result.toString();
    }

    static final class Row {
        final String label, temp, text, rain;
        Row(String label, List<JSONObject> samples) {
            this.label = label;
            List<Double> temps = new ArrayList<>();
            Map<String, Integer> votes = new LinkedHashMap<>();
            double max = -1;
            for (JSONObject sample : samples) {
                double t = sample.optDouble("temp", Double.NaN);
                if (Double.isFinite(t)) temps.add(t);
                double p = sample.optDouble("pop", Double.NaN);
                if (p >= 0 && p <= 100) max = Math.max(max, p);
                String desc = sample.isNull("text") ? "" : sample.optString("text", "").trim();
                if (!desc.isEmpty()) votes.merge(desc, 1, Integer::sum);
            }
            Collections.sort(temps);
            int n = temps.size();
            temp = n == 0 ? "–" : Math.round((temps.get((n-1)/2) + temps.get(n/2)) / 2) + "°";
            text = votes.isEmpty() ? "–" : Collections.max(votes.entrySet(), Map.Entry.comparingByValue()).getKey();
            rain = max < 0 ? "" : Math.round(max) + "%";
        }
    }

    List<Row> rows(JSONArray sources, long now) {
        LocalDateTime start = Instant.ofEpochMilli(now).atOffset(zone).toLocalDateTime().truncatedTo(ChronoUnit.HOURS);
        TreeMap<LocalDateTime, List<JSONObject>> grouped = new TreeMap<>();
        Map<String, JSONArray> data = new HashMap<>();
        for (int i = 0; i < sources.length(); i++) {
            JSONObject s = sources.optJSONObject(i);
            if (s != null && s.optBoolean("ok") && !s.optBoolean("stale") && !s.optBoolean("pending"))
                data.put(s.optString("id"), s.optJSONArray("hourly"));
        }
        for (String id : ids) {
            JSONArray hours = data.get(id);
            if (hours == null) continue;
            Set<LocalDateTime> seen = new HashSet<>();
            for (int i = 0; i < hours.length(); i++) {
                JSONObject h = hours.optJSONObject(i);
                if (h == null) continue;
                try {
                    LocalDateTime time = LocalDateTime.parse(h.optString("time"));
                    if (time.isBefore(start) || !time.isBefore(start.plusHours(24)) || !seen.add(time)) continue;
                    grouped.computeIfAbsent(time, k -> new ArrayList<>()).add(h);
                } catch (DateTimeParseException ignored) { /* Ignore one damaged sample. */ }
            }
        }
        List<Row> result = new ArrayList<>();
        for (Map.Entry<LocalDateTime, List<JSONObject>> e : grouped.entrySet()) {
            String label = e.getKey().equals(start) ? "现在" : String.format(Locale.ROOT, "%02d时", e.getKey().getHour());
            Row row = new Row(label, e.getValue());
            if (!row.temp.equals("–") || !row.text.equals("–") || !row.rain.isEmpty()) result.add(row);
            if (result.size() == 8) break;
        }
        return result;
    }
}

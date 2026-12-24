package top.jie02.juheweather;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.*;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

public class HourlyWidget extends AppWidgetProvider {
    private static final String REFRESH = "top.jie02.juheweather.REFRESH";
    private static SharedPreferences.OnSharedPreferenceChangeListener listener;

    static void observe(Context app) {
        if (listener != null) return;
        Handler handler = new Handler(Looper.getMainLooper());
        Runnable redraw = () -> update(app, false);
        listener = (prefs, key) -> {
            if ("cache".equals(key) || "cities".equals(key) || "settings".equals(key) || "idx".equals(key)) {
                // Capacitor saves the city list and active index separately.
                handler.removeCallbacks(redraw);
                handler.postDelayed(redraw, 180);
            }
        };
        app.getSharedPreferences("CapacitorStorage", 0).registerOnSharedPreferenceChangeListener(listener);
    }

    static int[] ids(Context c) {
        return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, HourlyWidget.class));
    }

    @Override public void onReceive(Context c, Intent intent) {
        if (REFRESH.equals(intent.getAction())) update(c, true);
        else super.onReceive(c, intent);
    }

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] widgets) { update(c, false); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle options) {
        update(c, false);
    }
    @Override public void onDisabled(Context c) {
        c.getSystemService(android.app.job.JobScheduler.class).cancel(ForecastJob.ID);
        WidgetData.clear(c);
    }

    static void update(Context c, boolean force) {
        int[] widgets = ids(c);
        if (widgets.length == 0) return;
        long now = System.currentTimeMillis();
        Hours city = WidgetData.selected(c);
        WidgetData data = WidgetData.load(c, city, now);
        draw(c, widgets, city, data, now);
        if (city != null && (force || data.rows.isEmpty() || now - data.at >= 30 * 60000L)) ForecastJob.enqueue(c);
    }

    static void afterFetch(Context c) {
        long now = System.currentTimeMillis();
        Hours city = WidgetData.selected(c);
        draw(c, ids(c), city, WidgetData.load(c, city, now), now);
    }

    private static void draw(Context c, int[] ids, Hours city, WidgetData data, long now) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        for (int id : ids) {
            int width = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 300);
            manager.updateAppWidget(id, build(c, width, city, data, now));
        }
    }

    static RemoteViews views(Context c, int width, long now) {
        Hours city = WidgetData.selected(c);
        return build(c, width, city, WidgetData.load(c, city, now), now);
    }

    private static RemoteViews build(Context c, int width, Hours city, WidgetData data, long now) {
        RemoteViews card = new RemoteViews(c.getPackageName(), R.layout.hourly_widget);
        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        card.setOnClickPendingIntent(R.id.card, PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), flags));
        card.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 1,
                new Intent(c, HourlyWidget.class).setAction(REFRESH), flags));
        // Launchers may reapply actions to the old view hierarchy without reinflating it.
        card.removeAllViews(R.id.hours);
        card.setTextViewText(R.id.city, city == null ? c.getString(R.string.app_name) : city.city.optString("name"));
        if (city == null || data.rows.isEmpty()) {
            card.setViewVisibility(R.id.hours, View.GONE);
            card.setViewVisibility(R.id.empty, View.VISIBLE);
            card.setTextViewText(R.id.stamp, "");
            card.setTextViewText(R.id.empty, city == null ? c.getString(R.string.hourly_empty) : "暂无小时预报 · 点 ↻ 重试");
            return card;
        }
        boolean old = now - data.at >= 3600000L;
        String time = DateTimeFormatter.ofPattern(old ? "MM/dd HH:mm" : "HH:mm", Locale.ROOT)
                .withZone(city.zone).format(Instant.ofEpochMilli(data.at));
        card.setTextViewText(R.id.stamp, time + (old ? " 缓存" : " 更新"));
        card.setViewVisibility(R.id.empty, View.GONE);
        card.setViewVisibility(R.id.hours, View.VISIBLE);
        int count = Math.min(data.rows.size(), Math.max(3, (width - 20) / 46));
        for (int i = 0; i < count; i++) {
            Hours.Row row = data.rows.get(i);
            RemoteViews cell = new RemoteViews(c.getPackageName(), R.layout.hourly_cell);
            cell.setTextViewText(R.id.hour, row.label);
            cell.setTextViewText(R.id.degree, row.temp);
            cell.setTextViewText(R.id.sky, row.text);
            cell.setTextViewText(R.id.pop, row.rain);
            cell.setContentDescription(R.id.pop, row.rain.isEmpty() ? "" : "降水概率 " + row.rain);
            card.addView(R.id.hours, cell);
        }
        return card;
    }
}

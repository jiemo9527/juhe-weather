package top.jie02.juheweather;

import android.app.job.*;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import org.json.*;
import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;

/** One network-constrained job for all widget instances; periodic ticks come from AppWidgetManager. */
public class ForecastJob extends JobService {
    static final int ID = 742502;
    private Thread active;

    static void enqueue(Context c) {
        JobScheduler scheduler = c.getSystemService(JobScheduler.class);
        Hours city = WidgetData.selected(c);
        if (city == null || city.ids.isEmpty()) return;
        JobInfo pending = scheduler.getPendingJob(ID);
        String request = city.url();
        if (pending == null || !request.equals(pending.getExtras().getString("request"))) {
            // Reusing the ID supersedes an obsolete pending or running selection.
            android.os.PersistableBundle extras = new android.os.PersistableBundle();
            extras.putString("request", request);
            scheduler.schedule(new JobInfo.Builder(ID, new ComponentName(c, ForecastJob.class))
                    .setExtras(extras).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
        }
    }

    @Override public boolean onStartJob(JobParameters params) {
        Hours city = WidgetData.selected(this);
        if (city == null || city.ids.isEmpty() || HourlyWidget.ids(this).length == 0) return false;
        active = new Thread(() -> {
            Thread current = Thread.currentThread();
            JSONArray response;
            try { response = fetch(city); }
            catch (IOException | JSONException | RuntimeException failure) { response = null; }
            JSONArray result = response;
            new Handler(Looper.getMainLooper()).post(() -> {
                if (active != current) return;
                active = null;
                try {
                    if (HourlyWidget.ids(this).length == 0) return;
                    if (result != null) WidgetData.save(this, city, result, System.currentTimeMillis());
                    HourlyWidget.afterFetch(this);
                } catch (JSONException invalid) { /* Preserve cached hours. */ }
                finally { jobFinished(params, false); }
            });
        }, "hourly-weather");
        active.start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (active != null) active.interrupt();
        active = null;
        return false;
    }

    static JSONArray fetch(Hours city) throws IOException, JSONException {
        HttpsURLConnection conn = (HttpsURLConnection) new URL(city.url()).openConnection();
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(24000);
        conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("Accept", "application/json");
        try {
            if (conn.getResponseCode() != 200) throw new IOException("Weather service unavailable");
            try (InputStream stream = conn.getInputStream(); ByteArrayOutputStream body = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                for (int n; (n = stream.read(buffer)) != -1;) {
                    if (body.size() + n > 1048576 || Thread.currentThread().isInterrupted()) throw new IOException("Response aborted");
                    body.write(buffer, 0, n);
                }
                return new JSONArray(body.toString("UTF-8"));
            }
        } finally { conn.disconnect(); }
    }
}

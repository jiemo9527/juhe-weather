package top.jie02.juheweather;

import android.appwidget.AppWidgetManager;
import android.content.*;
import android.widget.*;
import android.view.View;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class WidgetTest {
    private final Context context = RuntimeEnvironment.getApplication();
    private final SharedPreferences prefs = context.getSharedPreferences("CapacitorStorage", 0);

    @Test public void actualRemoteViewsFollowSelectedCityAndHideExpiredData() throws Exception {
        prefs.edit().putString("cities", "[{key:'a',name:'北京'},{key:'b',name:'上海',shift:28800}]")
                .putString("idx", "1").putString("settings", "{sources:{accu:false}}")
                .putString("cache", new JSONObject().put("b", new JSONObject().put("at", HoursTest.NOW)
                        .put("sources", new JSONObject().put("apple", new JSONArray(HoursTest.DATA).get(0))
                                .put("caiyun", new JSONArray(HoursTest.DATA).get(1)))).toString()).commit();
        View v = view(HoursTest.NOW);
        assertEquals("上海", ((TextView)v.findViewById(R.id.city)).getText().toString());
        LinearLayout hours = v.findViewById(R.id.hours);
        assertEquals(2, hours.getChildCount());
        assertEquals("1°", ((TextView)hours.findViewById(R.id.degree)).getText().toString());
        assertEquals("0%", ((TextView)hours.findViewById(R.id.pop)).getText().toString());
        assertTrue(hours.getChildAt(0).getWidth() > 0);
        assertTrue(v.findViewById(R.id.refresh).hasOnClickListeners());
        assertTrue(v.hasOnClickListeners());
        assertEquals(View.VISIBLE, view(HoursTest.NOW + 7200000).findViewById(R.id.empty).getVisibility());
        prefs.edit().putString("idx", "0").apply();
        assertEquals(View.VISIBLE, view(HoursTest.NOW).findViewById(R.id.empty).getVisibility());
        prefs.edit().clear().apply();
        assertEquals(context.getString(R.string.hourly_empty), ((TextView)view(HoursTest.NOW).findViewById(R.id.empty)).getText().toString());
    }

    @Test public void refreshStoresOnlyCurrentValidForecastAndRetainsItOnFailure() throws Exception {
        prefs.edit().putString("cities", "[{key:'a',name:'北京',lat:40,lon:116},{key:'b',name:'上海',lat:31,lon:121}]").apply();
        Hours city = WidgetData.selected(context);
        assertTrue(WidgetData.save(context, city, new JSONArray(HoursTest.DATA), HoursTest.NOW));
        assertFalse(WidgetData.save(context, city, new JSONArray(), HoursTest.NOW + 1));
        assertEquals(2, WidgetData.load(context, city, HoursTest.NOW + 2).rows.size());
        prefs.edit().putString("idx", "1").apply();
        assertFalse(WidgetData.save(context, city, new JSONArray(HoursTest.DATA), HoursTest.NOW + 3));
        assertTrue(WidgetData.load(context, WidgetData.selected(context), HoursTest.NOW + 3).rows.isEmpty());
    }

    @Test public void reapplyClearsPreviousForecastAndCity() throws Exception {
        prefs.edit().putString("cities", "[{key:'a',name:'北京'},{key:'b',name:'上海'}]").apply();
        Hours first = WidgetData.selected(context);
        assertTrue(WidgetData.save(context, first, new JSONArray(HoursTest.DATA), HoursTest.NOW));
        View v = view(HoursTest.NOW);
        assertEquals(View.VISIBLE, v.findViewById(R.id.hours).getVisibility());
        prefs.edit().putString("idx", "1").apply();
        HourlyWidget.views(context, 280, HoursTest.NOW).reapply(context, v);
        assertEquals(View.VISIBLE, v.findViewById(R.id.empty).getVisibility());
        assertEquals(0, ((LinearLayout)v.findViewById(R.id.hours)).getChildCount());
        assertEquals("", ((TextView)v.findViewById(R.id.stamp)).getText().toString());
        prefs.edit().clear().apply();
        HourlyWidget.views(context, 280, HoursTest.NOW).reapply(context, v);
        assertEquals("聚合天气", ((TextView)v.findViewById(R.id.city)).getText().toString());
    }

    @Test public void offlineForegroundRetainsValidHoursWithOriginalStamp() throws Exception {
        JSONObject old = new JSONArray(HoursTest.DATA).getJSONObject(0).put("stale",true);
        JSONObject entry = new JSONObject().put("at",HoursTest.NOW).put("sources",new JSONObject().put("apple",old));
        prefs.edit().putString("cities", "[{key:'a',name:'北京'}]")
                .putString("cache", new JSONObject().put("a",entry).toString()).apply();
        WidgetData data = WidgetData.load(context,WidgetData.selected(context),HoursTest.NOW+1);
        assertEquals(2, data.rows.size());
        assertEquals(HoursTest.NOW, data.at);
    }

    @Test public void dailyOnlySuccessCannotDisplaceNewerBackgroundHours() throws Exception {
        JSONObject stale = new JSONArray(HoursTest.DATA).getJSONObject(0).put("stale",true).put("sampleAt",HoursTest.NOW-120000);
        JSONObject daily = new JSONObject("{id:'moji',ok:true,hourly:[]}");
        JSONObject entry = new JSONObject().put("at",HoursTest.NOW).put("sources",new JSONObject().put("apple",stale).put("moji",daily));
        prefs.edit().putString("cities", "[{key:'a',name:'北京'}]")
                .putString("cache", new JSONObject().put("a",entry).toString()).apply();
        Hours city = WidgetData.selected(context);
        assertEquals(HoursTest.NOW-120000, WidgetData.load(context,city,HoursTest.NOW).at);
        assertTrue(WidgetData.save(context,city,new JSONArray(HoursTest.DATA),HoursTest.NOW-60000));
        assertEquals(HoursTest.NOW-60000, WidgetData.load(context,city,HoursTest.NOW).at);
    }

    @Test public void switchDuringFetchReplacesJobButSameSelectionCoalesces() {
        prefs.edit().putString("cities", "[{key:'a',name:'北京'},{key:'b',name:'上海'}]").apply();
        android.app.job.JobScheduler scheduler = context.getSystemService(android.app.job.JobScheduler.class);
        ForecastJob.enqueue(context);
        var first = scheduler.getPendingJob(ForecastJob.ID);
        ForecastJob.enqueue(context);
        assertEquals(first.getExtras().getString("request"),scheduler.getPendingJob(ForecastJob.ID).getExtras().getString("request"));
        prefs.edit().putString("idx", "1").apply();
        ForecastJob.enqueue(context);
        var second = scheduler.getPendingJob(ForecastJob.ID);
        assertNotEquals(first.getExtras().getString("request"),second.getExtras().getString("request"));
    }

    @Test public void refreshRequiresNetworkAndStopsOnRemoval() {
        prefs.edit().putString("cities", "[{key:'a',name:'北京',lat:40,lon:116}]").apply();
        ForecastJob.enqueue(context);
        android.app.job.JobScheduler scheduler = context.getSystemService(android.app.job.JobScheduler.class);
        assertEquals(android.app.job.JobInfo.NETWORK_TYPE_ANY, scheduler.getPendingJob(ForecastJob.ID).getNetworkType());
        new HourlyWidget().onDisabled(context);
        assertNull(scheduler.getPendingJob(ForecastJob.ID));
    }

    private View view(long now) {
        View v = HourlyWidget.views(context, 280, now).apply(context, new FrameLayout(context));
        v.measure(View.MeasureSpec.makeMeasureSpec(280, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(116, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, 280, 116);
        return v;
    }

    @Test public void launcherCanDiscoverWidget() {
        Intent update = new Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setPackage(context.getPackageName());
        assertTrue(context.getPackageManager().queryBroadcastReceivers(update, 0).stream()
                .anyMatch(info -> info.activityInfo.name.endsWith(".HourlyWidget") && !info.activityInfo.exported));
    }
}

package top.jie02.juheweather;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WeatherCard")
public class WeatherCardPlugin extends Plugin {
    @PluginMethod public void pin(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject result = new JSObject();
            try {
                AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
                ComponentName provider = new ComponentName(getContext(), HourlyWidget.class);
                result.put("requested", manager.isRequestPinAppWidgetSupported()
                        && manager.requestPinAppWidget(provider, null, null));
            } catch (RuntimeException unsupported) {
                result.put("requested", false);
            }
            call.resolve(result);
        });
    }
}

package top.jie02.juheweather;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WeatherCardPlugin.class);
        super.onCreate(savedInstanceState);
        HourlyWidget.observe(getApplicationContext());
        EdgeToEdge.enable(this);
    }
}

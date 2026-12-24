package top.jie02.juheweather;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import java.time.Instant;
import static org.junit.Assert.*;

public class HoursTest {
    static final long NOW = Instant.parse("2026-12-31T15:49:00Z").toEpochMilli();
    static final String DATA = """
        [{"id":"apple","ok":true,"hourly":[
          {"time":"2026-12-31T22:00","temp":99},
          {"time":"2026-12-31T23:00","temp":-1,"text":"阴","pop":0},
          {"time":"2027-01-01T00:00","temp":null,"text":"小雨","pop":null},
          {"time":"bad","temp":30}]},
         {"id":"caiyun","ok":true,"hourly":[
          {"time":"2027-01-01T00:00","temp":0,"text":"雪","pop":101},
          {"time":"2026-12-31T23:00","temp":3,"text":"晴"}]},
         {"id":"moji","ok":false},{"id":"accu","ok":true,"hourly":[
          {"time":"2026-12-31T23:00","temp":56,"pop":85}]}]
        """;

    @Test public void combinesEnabledSourcesAcrossMidnight() throws Exception {
        Hours city = new Hours(new JSONObject("{key:'weathercn:1',name:'上海',lat:31,lon:121,shift:28800}"),
                new JSONObject("{accu:false}"));
        var rows = city.rows(new JSONArray(DATA), NOW);
        assertEquals(2, rows.size());
        assertEquals("现在", rows.get(0).label);
        assertEquals("1°", rows.get(0).temp);
        assertEquals("晴", rows.get(0).text);
        assertEquals("0%", rows.get(0).rain);
        assertEquals("00时", rows.get(1).label);
        assertEquals("0°", rows.get(1).temp);
        assertEquals("", rows.get(1).rain);
        assertTrue(city.rows(new JSONArray(DATA), NOW + 7200000).isEmpty());
        assertFalse(city.url().contains("accu"));
        assertTrue(city.url().contains("key=weathercn%3A1"));
    }
}

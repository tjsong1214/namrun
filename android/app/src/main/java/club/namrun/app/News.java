package club.namrun.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Locale;

/** 새 정모가 기록됐는지 서버에 묻고 알린다. */
final class News {
    private static final String AFTER = "newsAfter";

    private News() { }

    /** 다른 스레드에서 부른다. */
    static synchronized void check(Context c) throws IOException, JSONException {
        String token = Sync.token(c);
        // 알림을 허용하기 전에는 묻지 않는다. 허용한 때부터 새 정모를 알린다.
        if (token.isEmpty() || !Sync.has(c, Reminder.PERMISSION)) return;
        SharedPreferences prefs = Sync.prefs(c);
        String after = prefs.getString(AFTER, null);
        JSONObject got = new JSONObject(Sync.post("news", token, new JSONObject().put("after", after == null ? JSONObject.NULL : after)));
        prefs.edit().putString(AFTER, got.getString("after")).apply();
        show(c, got.getJSONArray("meets"));
    }

    static void show(Context c, JSONArray meets) throws JSONException {
        for (int i = 0; i < meets.length(); i++) {
            JSONObject m = meets.getJSONObject(i);
            String[] day = m.getString("met_on").split("-");
            String text = String.format(Locale.KOREA, "%d월 %d일, %s, %.1fkm. %d명이 함께 달렸어요", Integer.parseInt(day[1]), Integer.parseInt(day[2]),
                    m.getString("place"), Math.floor(m.getInt("distance_m") / 100.0) / 10, m.getInt("count"));
            String id = m.getString("id");
            Reminder.show(c, 100 + (id.hashCode() & 0xFFFFFF), "meets", "새 정모가 기록됐어요!", text, "meet", id);
        }
    }
}

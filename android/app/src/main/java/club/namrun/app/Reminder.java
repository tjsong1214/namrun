package club.namrun.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;

/** 알림을 띄운다. 관리자에게는 일요일 밤 11시(한국 시간)에 결과 카드를 공유하라고 알린다. */
public class Reminder extends BroadcastReceiver {
    static final String PERMISSION = Manifest.permission.POST_NOTIFICATIONS;
    private static final String ON = "remind", LAST = "reminded";

    /** 앱 화면이 관리자인지 알려줄 때마다 부른다. 처음 켤 때만 켜졌다고 알린다. */
    static synchronized void set(Context c, boolean on) {
        SharedPreferences prefs = Sync.prefs(c);
        if (on && !prefs.getBoolean(ON, false)) {
            // 이미 지나간 일요일은 알리지 않는다.
            prefs.edit().putBoolean(ON, true).putLong(LAST, sunday(ZonedDateTime.now()).toEpochSecond()).apply();
            show(c, 2, "weekly", "주간 결과 알림을 켰어요", "일요일 밤 11시에 결과 카드를 공유하라고 알려드릴게요", "week", "");
        } else if (!on) {
            prefs.edit().putBoolean(ON, false).apply();
        }
        check(c);
    }

    /** 가장 최근에 지난 일요일 밤 11시 */
    static ZonedDateTime sunday(ZonedDateTime now) {
        ZonedDateTime seoul = now.withZoneSameInstant(ZoneId.of("Asia/Seoul"));
        ZonedDateTime at = seoul.with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY)).truncatedTo(ChronoUnit.DAYS).withHour(23);
        return at.isAfter(seoul) ? at.minusWeeks(1) : at;
    }

    /** 알릴 때가 됐으면 알리고 다음 일요일을 예약한다. 휴대폰이 꺼져 있었으면 12시간 안에 켰을 때 알린다. */
    static synchronized void check(Context c) {
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        PendingIntent alarm = PendingIntent.getBroadcast(c, 1, new Intent(c, Reminder.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        SharedPreferences prefs = Sync.prefs(c);
        if (!prefs.getBoolean(ON, false)) {
            alarms.cancel(alarm);
            return;
        }
        ZonedDateTime now = ZonedDateTime.now(), last = sunday(now);
        if (prefs.getLong(LAST, 0) < last.toEpochSecond()) {
            prefs.edit().putLong(LAST, last.toEpochSecond()).apply();
            if (Duration.between(last, now).toHours() < 12) {
                show(c, 1, "weekly", "이번 주 결과가 나왔어요!", "금액을 확인하고, 결과 카드를 단톡방에 공유해 주세요", "week", last.toLocalDate().minusDays(6).toString());
            }
        }
        long next = last.plusWeeks(1).toInstant().toEpochMilli();
        if (alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm);
    }

    static void show(Context c, int id, String channel, String title, String text, String key, String value) {
        if (!Sync.has(c, PERMISSION)) return;
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(channel, "meets".equals(channel) ? "새 정모 알림" : "주간 결과 알림", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        open.putExtra(key, value);
        manager.notify(id, new Notification.Builder(c, channel).setSmallIcon(R.drawable.ic_shoe).setColor(0xFFFF7A45)
                .setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).build());
    }

    /** 예약한 시각, 휴대폰을 켠 뒤, 앱을 업데이트한 뒤 */
    @Override
    public void onReceive(Context context, Intent intent) {
        check(context);
    }
}

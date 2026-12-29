package club.namrun.app;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** 앱을 열지 않아도 약 15분마다 새 정모를 확인하고, 한 시간마다 새 기록을 보낸다. 정확한 시각은 휴대폰이 정한다. */
public class SyncJob extends JobService {
    private static final int ID = 1;
    private static final long PERIOD = 15 * 60 * 1000L;

    static void schedule(Context c) {
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        JobInfo old = jobs.getPendingJob(ID);
        if (old != null && old.getIntervalMillis() == PERIOD) return;
        jobs.schedule(new JobInfo.Builder(ID, new ComponentName(c, SyncJob.class))
                .setPeriodic(PERIOD)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        Reminder.check(this); // 예약한 알림이 어떤 이유로든 빠졌을 때를 위해
        if (Sync.token(this).isEmpty()) return false;
        new Thread(() -> {
            try {
                News.check(getApplicationContext());
            } catch (Exception e) {
                // 다음 주기에 다시 묻는다.
            }
            try {
                long sent = Sync.prefs(this).getLong("sent", 0), now = System.currentTimeMillis();
                if (Sync.has(this, Sync.BACKGROUND) && Math.abs(now - sent) > 50 * 60 * 1000L) {
                    Sync.run(getApplicationContext());
                    Sync.prefs(this).edit().putLong("sent", now).apply();
                }
            } catch (Exception e) {
                // 다음 주기에 다시 보낸다. 최근 29일을 매번 읽으므로 빠지는 기록이 없다.
            }
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}

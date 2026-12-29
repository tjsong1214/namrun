package club.namrun.app;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 새 앱이 나왔는지 보고, 앱 안에서 받아 설치 창을 연다. 서명이 다른 파일은 안드로이드가 막는다. */
public class Updater extends BroadcastReceiver {
    private static final String RELEASES = "https://github.com/tjsong1214/namrun/releases/latest";
    /** 화면에 보여줄 진행 상황. 앱이 열려 있을 때만 있다. */
    static volatile Consumer<String> listener;

    static int current(Context c) {
        try {
            return (int) c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode();
        } catch (PackageManager.NameNotFoundException e) {
            return 0;
        }
    }

    static int latest() throws IOException {
        HttpURLConnection http = open(RELEASES);
        try {
            http.setInstanceFollowRedirects(false);
            String to = http.getHeaderField("Location");
            Matcher m = Pattern.compile("/tag/v1\\.0\\.(\\d{1,6})$").matcher(to == null ? "" : to);
            return m.find() ? Integer.parseInt(m.group(1)) : 0;
        } finally {
            http.disconnect();
        }
    }

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection http = (HttpURLConnection) new URL(url).openConnection();
        http.setConnectTimeout(15000);
        http.setReadTimeout(30000);
        return http;
    }

    static void tell(String text) {
        Consumer<String> to = listener;
        if (to != null) to.accept(text);
    }

    /** 다른 스레드에서 부른다. */
    static synchronized void install(Context c) {
        PackageInstaller installer = c.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : installer.getMySessions()) {
            try {
                installer.abandonSession(old.getSessionId());
            } catch (SecurityException e) {
                // 이미 끝난 설치
            }
        }
        int id = -1;
        try {
            tell("새 앱을 받고 있어요");
            HttpURLConnection http = open(RELEASES + "/download/namrun.apk");
            try {
                if (http.getResponseCode() != 200) throw new IOException("http " + http.getResponseCode());
                long size = http.getContentLengthLong(), got = 0;
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(c.getPackageName());
                id = installer.createSession(params);
                try (PackageInstaller.Session session = installer.openSession(id)) {
                    try (InputStream in = http.getInputStream(); OutputStream out = session.openWrite("namrun.apk", 0, size)) {
                        byte[] buffer = new byte[65536];
                        for (int n; (n = in.read(buffer)) > 0; got += n) out.write(buffer, 0, n);
                        session.fsync(out);
                    }
                    if (size > 0 && got != size) throw new IOException("size");
                    tell("설치 창에서 업데이트를 눌러주세요");
                    // 설치 결과를 담아 돌려받아야 해서 바꿀 수 있는 형태로 만든다. 받는 곳은 이 앱뿐이다.
                    session.commit(PendingIntent.getBroadcast(c, 2, new Intent(c, Updater.class),
                            PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT).getIntentSender());
                }
            } finally {
                http.disconnect();
            }
        } catch (IOException | RuntimeException e) {
            if (id != -1) try {
                installer.abandonSession(id);
            } catch (SecurityException ignored) {
                // 이미 끝난 설치
            }
            tell("새 앱을 받지 못했어요. 다시 눌러주세요");
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
            if (confirm != null) context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
            tell("업데이트를 멈췄어요. 다시 누르면 이어서 할 수 있어요");
        } else if (status != PackageInstaller.STATUS_SUCCESS) {
            tell("설치하지 못했어요. 이 화면을 캡처해 주세요 (" + status + ")");
        }
    }
}

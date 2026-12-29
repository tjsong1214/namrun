package club.namrun.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;

/** 앱 화면(웹)을 띄우고, 로그인한 뒤 가민 기록을 보낸다. */
public class MainActivity extends Activity {
    private static final String HOME = "https://tjsong1214.github.io/namrun/";
    private WebView web;
    private boolean asking;
    private boolean announce;
    private boolean updating;
    private ValueCallback<Uri[]> picking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.sky));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request.getUrl().toString().startsWith(HOME)) return false;
                if ("https".equals(request.getUrl().getScheme())) {
                    startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = callback;
                try {
                    // 고른 사진만 받는다. 사진첩 전체를 보는 권한은 요청하지 않는다.
                    startActivityForResult(new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*"), 10);
                } catch (ActivityNotFoundException e) {
                    picking = null;
                    return false;
                }
                return true;
            }
        });
        // 이 화면에는 우리 주소만 열리므로 다른 사이트는 이 기능을 부를 수 없다.
        web.addJavascriptInterface(new Bridge(), "NamrunApp");
        setContentView(web);
        Updater.listener = text -> toWeb("namrunUpdate", JSONObject.quote(text));
        String week = state == null ? week(getIntent()) : "", meet = state == null ? meet(getIntent()) : "";
        web.loadUrl(HOME + (!week.isEmpty() ? "#w=" + week : !meet.isEmpty() ? "#m=" + meet : invite(getIntent())));
    }

    @Override
    protected void onDestroy() {
        Updater.listener = null;
        super.onDestroy();
    }

    private void toWeb(String function, String argument) {
        runOnUiThread(() -> {
            if (!isDestroyed()) web.evaluateJavascript("window." + function + " && window." + function + "(" + argument + ")", null);
        });
    }

    /** 알림을 눌러 들어왔을 때 보여줄 주 */
    private static String week(Intent intent) {
        String week = intent.getStringExtra("week");
        return week != null && week.matches("\\d{4}-\\d{2}-\\d{2}") ? week : "";
    }

    /** 새 정모 알림을 눌러 들어왔을 때 보여줄 정모 */
    private static String meet(Intent intent) {
        String meet = intent.getStringExtra("meet");
        return meet != null && meet.matches("[0-9a-f-]{36}") ? meet : "";
    }

    private static String invite(Intent intent) {
        Uri uri = intent.getData();
        if (uri == null || !"namrun".equals(uri.getScheme())) return "";
        String code = uri.getQueryParameter("i");
        return code != null && code.matches("[A-Za-z0-9_-]{8,64}") ? "#i=" + code : "";
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String invite = invite(intent);
        if (!invite.isEmpty()) web.loadUrl(HOME + invite);
        else if (!week(intent).isEmpty()) toWeb("namrunReport", "'" + week(intent) + "'");
        else if (!meet(intent).isEmpty()) toWeb("namrunMeet", "'" + meet(intent) + "'");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (Sync.canRead(this)) sync();
        news();
        if (updating) {
            updating = false;
            if (getPackageManager().canRequestPackageInstalls()) update();
            else Updater.tell("설치를 허용하면 업데이트할 수 있어요");
        }
    }

    private void update() {
        if (getPackageManager().canRequestPackageInstalls()) {
            new Thread(() -> Updater.install(getApplicationContext())).start();
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle("처음 한 번만 허용해 주세요")
                .setMessage("다음 화면에서 '男산 러닝클럽'의 설치 허용을 켜고 뒤로 돌아오면, 새 앱을 바로 받아요.")
                .setPositiveButton("설정 열기", (d, w) -> {
                    updating = true;
                    startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                })
                .setNegativeButton("나중에", null)
                .show();
    }

    /** 관리자 휴대폰에서만 주간 알림을 켠다. */
    private void remind(boolean on) {
        if (!on || Sync.has(this, Reminder.PERMISSION)) Reminder.set(this, on);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    private class Bridge {
        @JavascriptInterface
        public void setToken(String token) {
            String next = token != null && token.matches("[0-9a-f]{64}") ? token : "";
            boolean changed = !next.equals(Sync.token(MainActivity.this));
            Sync.prefs(MainActivity.this).edit().putString("token", next).apply();
            if (!next.isEmpty()) runOnUiThread(() -> ready(changed));
        }

        @JavascriptInterface
        public int version() {
            return Updater.current(MainActivity.this);
        }

        /** 새 버전이 있으면 화면에 알린다. */
        @JavascriptInterface
        public void checkUpdate() {
            new Thread(() -> {
                try {
                    toWeb("namrunLatest", String.valueOf(Updater.latest()));
                } catch (IOException e) {
                    // 인터넷이 안 되면 다음에 다시 본다.
                }
            }).start();
        }

        @JavascriptInterface
        public void update() {
            runOnUiThread(MainActivity.this::update);
        }

        @JavascriptInterface
        public void setReminder(boolean on) {
            runOnUiThread(() -> remind(on));
        }

        /** 결과 카드를 카카오톡 등으로 보내는 창을 연다. */
        @JavascriptInterface
        public boolean shareImages(String json) {
            ArrayList<Uri> uris = new ArrayList<>();
            try {
                JSONArray images = new JSONArray(json);
                File folder = ShareFiles.folder(MainActivity.this);
                if (!folder.isDirectory() && !folder.mkdirs()) return false;
                File[] old = folder.listFiles();
                long now = System.currentTimeMillis();
                // 받는 앱이 아직 읽고 있을 수 있어 한 시간 지난 것만 지운다.
                if (old != null) for (File f : old) if (now - f.lastModified() > 3600000L) f.delete();
                for (int i = 0; i < images.length() && i < 5; i++) {
                    String name = "namrun-" + now + "-" + i + ".jpg";
                    try (OutputStream out = new FileOutputStream(new File(folder, name))) {
                        out.write(Base64.decode(images.getString(i), Base64.DEFAULT));
                    }
                    uris.add(ShareFiles.uri(name));
                }
            } catch (JSONException | IOException | IllegalArgumentException e) {
                return false;
            }
            if (uris.isEmpty()) return false;
            ClipData clip = ClipData.newUri(getContentResolver(), "namrun", uris.get(0));
            for (int i = 1; i < uris.size(); i++) clip.addItem(new ClipData.Item(uris.get(i)));
            Intent send = new Intent(Intent.ACTION_SEND_MULTIPLE).setType("image/jpeg")
                    .putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(clip);
            runOnUiThread(() -> {
                try {
                    // 카카오톡이 있으면 바로 채팅방 고르는 화면으로 간다.
                    startActivity(new Intent(send).setPackage("com.kakao.talk"));
                } catch (ActivityNotFoundException e) {
                    startActivity(Intent.createChooser(send, "결과 카드 보내기"));
                }
            });
            return true;
        }

        /** 정모 사진을 갤러리의 '男산 러닝클럽' 앨범에 저장한다. */
        @JavascriptInterface
        public boolean savePhoto(String base64, String name) {
            if (base64 == null || name == null || !name.matches("[A-Za-z0-9._-]{1,80}")) return false;
            ContentValues values = new ContentValues();
            values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
            values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
            values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + getString(R.string.app_name));
            values.put(MediaStore.Images.Media.IS_PENDING, 1);
            Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (uri == null) return false;
            try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                if (out == null) throw new IOException("open");
                out.write(Base64.decode(base64, Base64.DEFAULT));
            } catch (IOException | IllegalArgumentException e) {
                getContentResolver().delete(uri, null, null);
                return false;
            }
            values.clear();
            values.put(MediaStore.Images.Media.IS_PENDING, 0);
            getContentResolver().update(uri, values, null, null);
            return true;
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 10 || picking == null) return;
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        picking.onReceiveValue(uri == null ? null : new Uri[]{uri});
        picking = null;
    }

    private void ready(boolean changed) {
        if (Sync.canRead(this)) {
            SyncJob.schedule(this);
            if (changed) sync();
            // 가민 연결 창과 겹치지 않게 연결이 끝난 뒤 한 번만 묻는다.
            if (!announce && !Sync.has(this, Reminder.PERMISSION) && !Sync.prefs(this).getBoolean("askedNotify", false)) {
                Sync.prefs(this).edit().putBoolean("askedNotify", true).apply();
                requestPermissions(new String[]{Reminder.PERMISSION}, 3);
            }
        } else if (!asking) {
            asking = true;
            new AlertDialog.Builder(this)
                    .setTitle("가민 기록 연결하기")
                    .setMessage("다음 화면에서 운동과 거리를 허용해 주세요.\n\n가민에 기록된 달리기, 트레드밀, 하이킹의 날짜, 시간, 거리만 "
                            + "크루 앱으로 보냅니다. 위치나 심박, 그 밖의 정보는 보내지 않습니다.")
                    .setPositiveButton("연결하기", (d, w) -> requestPermissions(Sync.READ, 1))
                    .setNegativeButton("나중에", null)
                    .show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (code == 1) {
            if (!Sync.canRead(this)) {
                tell("아직 연결되지 않았어요", "휴대폰 설정에서 '헬스 커넥트'를 검색하고, 앱 권한에서 "
                        + "'男산 러닝클럽'의 운동과 거리를 켜주세요.");
                return;
            }
            announce = true;
            SyncJob.schedule(this);
            // 앱을 열지 않아도 보내기 위한 추가 권한. 거절해도 앱을 열 때 보낸다.
            if (Sync.has(this, Sync.BACKGROUND)) sync();
            else requestPermissions(new String[]{Sync.BACKGROUND}, 2);
        } else if (code == 2) {
            sync();
        } else if (code == 3) {
            if (Sync.has(this, Reminder.PERMISSION)) news();
            else tell("알림이 꺼져 있어요", "새 정모 소식을 받으려면 휴대폰 설정에서 '男산 러닝클럽'의 알림을 켜주세요.");
        }
    }

    private void news() {
        new Thread(() -> {
            try {
                News.check(getApplicationContext());
            } catch (Exception e) {
                // 다음에 다시 묻는다.
            }
        }).start();
    }

    private void sync() {
        boolean show = announce;
        new Thread(() -> {
            try {
                int count = Sync.run(getApplicationContext());
                runOnUiThread(() -> {
                    if (isDestroyed()) return;
                    web.evaluateJavascript("window.namrunRefresh && window.namrunRefresh()", null);
                    if (show && announce) {
                        announce = false;
                        tell("가민과 연결됐어요", "최근 한 달 동안의 달리기와 하이킹 " + count + "개를 확인했어요.\n"
                                + "1월 4일에 시작한 운동부터 순위에 들어가요.\n\n자동으로 보내기: "
                                + (Sync.has(this, Sync.BACKGROUND) ? "켜짐" : "꺼짐 (앱을 열 때 보내요)"));
                    }
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (isDestroyed() || !show || !announce) return;
                    announce = false;
                    tell("기록을 보내지 못했어요", "이 화면을 캡처해 주세요.\n\n" + e);
                });
            }
        }).start();
    }

    private void tell(String title, String message) {
        new AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton("확인", null).show();
    }
}

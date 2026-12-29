package club.namrun.healthtest;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.DataOrigin;
import android.health.connect.datatypes.DistanceRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.ExerciseSessionType;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.units.Length;
import android.os.Bundle;
import android.os.OutcomeReceiver;
import android.view.View;
import android.view.WindowInsets;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** 헬스 커넥트에 가민 달리기 거리가 들어오는지 확인하는 시험용 화면. 읽기만 하고 저장하거나 보내지 않는다. */
public class MainActivity extends Activity {
    private static final String[] PERMISSIONS = {
            "android.permission.health.READ_EXERCISE",
            "android.permission.health.READ_DISTANCE"
    };
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("M월 d일 (E)", Locale.KOREAN);
    private static final DateTimeFormatter DAY_TIME = DateTimeFormatter.ofPattern("M월 d일 (E) HH:mm", Locale.KOREAN);
    private static final int DAYS = 29; // 기본 권한으로 읽을 수 있는 30일 안쪽

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService callbacks = Executors.newSingleThreadExecutor();
    private TextView output;
    private Button button;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        int pad = Math.round(20 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, pad, pad, pad);

        TextView title = text(24);
        title.setText("가민 연동 시험");
        box.addView(title);

        TextView note = text(15);
        note.setText("헬스 커넥트의 운동과 거리를 최근 " + DAYS + "일만 읽습니다. "
                + "이 앱에는 인터넷 권한이 없어 기록이 휴대폰 밖으로 나가지 않습니다.\n");
        box.addView(note);

        button = new Button(this);
        button.setText("기록 읽기");
        button.setTextSize(18);
        button.setOnClickListener(v -> start());
        box.addView(button);

        output = text(16);
        output.setTextIsSelectable(true);
        output.setPadding(0, pad, 0, pad);
        box.addView(output);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.WHITE);
        scroll.addView(box);
        scroll.setOnApplyWindowInsetsListener((View v, WindowInsets in) -> {
            android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars());
            v.setPadding(0, bars.top, 0, bars.bottom);
            return in;
        });
        setContentView(scroll);
    }

    private TextView text(int size) {
        TextView t = new TextView(this);
        t.setTextSize(size);
        t.setTextColor(Color.rgb(20, 63, 51));
        return t;
    }

    private boolean granted() {
        for (String p : PERMISSIONS) {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    private void start() {
        if (granted()) load();
        else requestPermissions(PERMISSIONS, 1);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        if (granted()) load();
        else output.setText("운동과 거리 권한이 모두 필요합니다.\n\n창이 뜨지 않으면 휴대폰 설정에서 "
                + "'헬스 커넥트'를 검색하고, 앱 권한에서 '가민 시험'의 운동과 거리를 켜주세요.");
    }

    private void load() {
        button.setEnabled(false);
        output.setText("읽는 중...");
        worker.execute(() -> {
            String result;
            try {
                result = report();
            } catch (Exception e) {
                Throwable cause = e.getCause() == null ? e : e.getCause();
                result = "읽지 못했습니다. 이 화면을 캡처해 주세요.\n\n" + cause;
            }
            String shown = result;
            runOnUiThread(() -> {
                output.setText(shown);
                button.setEnabled(true);
            });
        });
    }

    private String report() throws Exception {
        HealthConnectManager manager = getSystemService(HealthConnectManager.class);
        if (manager == null) return "이 휴대폰에서 헬스 커넥트를 찾지 못했습니다.";

        Instant to = Instant.now();
        Instant from = to.minus(Duration.ofDays(DAYS));
        List<ExerciseSessionRecord> sessions = read(manager, ExerciseSessionRecord.class, from, to);
        List<DistanceRecord> distances = read(manager, DistanceRecord.class, from, to);
        sessions.sort((a, b) -> b.getStartTime().compareTo(a.getStartTime()));

        StringBuilder s = new StringBuilder();
        s.append("■ 운동 기록 ").append(sessions.size()).append("개\n");
        if (sessions.isEmpty()) s.append("아직 들어온 운동이 없습니다.\n");
        for (ExerciseSessionRecord r : sessions) {
            String app = origin(r);
            double sum = 0;
            int count = 0;
            for (DistanceRecord d : distances) {
                if (origin(d).equals(app) && !d.getStartTime().isBefore(r.getStartTime())
                        && !d.getEndTime().isAfter(r.getEndTime())) {
                    sum += d.getDistance().getInMeters();
                    count++;
                }
            }
            s.append('\n').append(DAY_TIME.format(r.getStartTime().atZone(SEOUL))).append(", ")
                    .append(type(r.getExerciseType())).append(", ")
                    .append(Duration.between(r.getStartTime(), r.getEndTime()).toMinutes()).append("분\n")
                    .append("거리 ").append(km(total(manager, r, app)))
                    .append(" (조각 ").append(count).append("개 합 ").append(km(sum)).append(")\n")
                    .append("넣은 앱: ").append(name(app)).append('\n');
        }

        // 걸은 거리가 함께 들어오는지 보려고, 하루 거리를 앱별로 따로 더한다.
        Map<LocalDate, Map<String, Double>> daily = new TreeMap<>(Collections.reverseOrder());
        for (DistanceRecord d : distances) {
            daily.computeIfAbsent(d.getStartTime().atZone(SEOUL).toLocalDate(), k -> new TreeMap<>())
                    .merge(origin(d), d.getDistance().getInMeters(), Double::sum);
        }
        s.append("\n\n■ 하루 거리 (걷기가 섞였을 수 있음)\n");
        if (daily.isEmpty()) s.append("아직 들어온 거리가 없습니다.\n");
        daily.forEach((day, apps) -> {
            s.append('\n').append(DAY.format(day)).append('\n');
            apps.forEach((app, m) -> s.append("  ").append(name(app)).append(": ").append(km(m)).append('\n'));
        });
        return s.toString();
    }

    /** 헬스 커넥트가 겹친 조각을 정리해 계산한, 운동 시간 안의 거리. */
    private double total(HealthConnectManager manager, ExerciseSessionRecord r, String app) throws Exception {
        if (!r.getEndTime().isAfter(r.getStartTime())) return 0;
        AggregateRecordsRequest<Length> request = new AggregateRecordsRequest.Builder<Length>(
                range(r.getStartTime(), r.getEndTime()))
                .addAggregationType(DistanceRecord.DISTANCE_TOTAL)
                .addDataOriginsFilter(new DataOrigin.Builder().setPackageName(app).build())
                .build();
        CompletableFuture<AggregateRecordsResponse<Length>> result = new CompletableFuture<>();
        manager.aggregate(request, callbacks, receiver(result));
        Length length = result.get(30, TimeUnit.SECONDS).get(DistanceRecord.DISTANCE_TOTAL);
        return length == null ? 0 : length.getInMeters();
    }

    private <T extends Record> List<T> read(HealthConnectManager manager, Class<T> kind, Instant from, Instant to)
            throws Exception {
        List<T> all = new ArrayList<>();
        long page = -1;
        do {
            ReadRecordsRequestUsingFilters.Builder<T> request = new ReadRecordsRequestUsingFilters.Builder<>(kind)
                    .setTimeRangeFilter(range(from, to))
                    .setPageSize(1000);
            if (page != -1) request.setPageToken(page);
            CompletableFuture<ReadRecordsResponse<T>> result = new CompletableFuture<>();
            manager.readRecords(request.build(), callbacks, receiver(result));
            ReadRecordsResponse<T> response = result.get(30, TimeUnit.SECONDS);
            all.addAll(response.getRecords());
            page = response.getNextPageToken();
        } while (page != -1);
        return all;
    }

    private static TimeInstantRangeFilter range(Instant from, Instant to) {
        return new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build();
    }

    private static <R> OutcomeReceiver<R, HealthConnectException> receiver(CompletableFuture<R> future) {
        return new OutcomeReceiver<>() {
            @Override
            public void onResult(R value) {
                future.complete(value);
            }

            @Override
            public void onError(HealthConnectException error) {
                future.completeExceptionally(error);
            }
        };
    }

    private static String origin(Record r) {
        String app = r.getMetadata().getDataOrigin().getPackageName();
        return app == null ? "" : app;
    }

    private static String name(String app) {
        return "com.garmin.android.apps.connectmobile".equals(app) ? "가민 커넥트 (" + app + ")" : app;
    }

    private static String type(int t) {
        if (t == ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING) return "달리기";
        if (t == ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING_TREADMILL) return "트레드밀";
        if (t == ExerciseSessionType.EXERCISE_SESSION_TYPE_WALKING) return "걷기";
        return "기타 운동 " + t;
    }

    private static String km(double meters) {
        return String.format(Locale.US, "%.2fkm", meters / 1000);
    }

    @Override
    protected void onDestroy() {
        worker.shutdownNow();
        callbacks.shutdownNow();
        super.onDestroy();
    }
}

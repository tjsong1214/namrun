package club.namrun.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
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
import android.health.connect.datatypes.units.Length;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;

/** 헬스 커넥트에서 가민이 넣은 달리기, 트레드밀, 하이킹만 읽어 서버로 보낸다. */
final class Sync {
    static final String[] READ = {"android.permission.health.READ_EXERCISE", "android.permission.health.READ_DISTANCE"};
    static final String BACKGROUND = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND";
    private static final String GARMIN = "com.garmin.android.apps.connectmobile";
    private static final String SERVER = "https://tvipnuqykhlqhzkijhfo.supabase.co/functions/v1/";
    private static final int DAYS = 29; // 기본 권한으로 읽을 수 있는 30일 안쪽
    private static final Executor DIRECT = Runnable::run;

    private Sync() { }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("namrun", Context.MODE_PRIVATE);
    }

    static String token(Context c) {
        return prefs(c).getString("token", "");
    }

    static boolean has(Context c, String permission) {
        return c.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean canRead(Context c) {
        return has(c, READ[0]) && has(c, READ[1]);
    }

    /** 보낸 달리기 수. 화면을 막지 않도록 다른 스레드에서 부른다. */
    static synchronized int run(Context c) throws Exception {
        String token = token(c);
        if (token.isEmpty() || !canRead(c)) return 0;
        HealthConnectManager manager = c.getSystemService(HealthConnectManager.class);
        if (manager == null) throw new IOException("health connect");

        Instant to = Instant.now();
        Instant from = to.minus(Duration.ofDays(DAYS));
        JSONArray runs = new JSONArray();
        for (ExerciseSessionRecord r : sessions(manager, from, to)) {
            int type = r.getExerciseType();
            if (type != ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING
                    && type != ExerciseSessionType.EXERCISE_SESSION_TYPE_RUNNING_TREADMILL
                    && type != ExerciseSessionType.EXERCISE_SESSION_TYPE_HIKING) continue;
            if (r.getStartTime().isBefore(from) || !r.getEndTime().isAfter(r.getStartTime())) continue;
            long meters = Math.round(distance(manager, r));
            if (meters <= 0) continue;
            runs.put(new JSONObject()
                    .put("started_at", r.getStartTime().toString())
                    .put("distance_m", meters)
                    .put("duration_s", Duration.between(r.getStartTime(), r.getEndTime()).getSeconds()));
        }
        post("sync", token, new JSONObject().put("from", from.toString()).put("runs", runs));
        return runs.length();
    }

    private static List<ExerciseSessionRecord> sessions(HealthConnectManager manager, Instant from, Instant to)
            throws Exception {
        List<ExerciseSessionRecord> all = new ArrayList<>();
        long page = -1;
        do {
            ReadRecordsRequestUsingFilters.Builder<ExerciseSessionRecord> request =
                    new ReadRecordsRequestUsingFilters.Builder<>(ExerciseSessionRecord.class)
                            .addDataOrigins(garmin()).setTimeRangeFilter(range(from, to)).setPageSize(500);
            if (page != -1) request.setPageToken(page);
            CompletableFuture<ReadRecordsResponse<ExerciseSessionRecord>> result = new CompletableFuture<>();
            manager.readRecords(request.build(), DIRECT, receiver(result));
            ReadRecordsResponse<ExerciseSessionRecord> response = result.get(30, TimeUnit.SECONDS);
            all.addAll(response.getRecords());
            page = response.getNextPageToken();
        } while (page != -1);
        return all;
    }

    private static double distance(HealthConnectManager manager, ExerciseSessionRecord r) throws Exception {
        AggregateRecordsRequest<Length> request =
                new AggregateRecordsRequest.Builder<Length>(range(r.getStartTime(), r.getEndTime()))
                        .addAggregationType(DistanceRecord.DISTANCE_TOTAL).addDataOriginsFilter(garmin()).build();
        CompletableFuture<AggregateRecordsResponse<Length>> result = new CompletableFuture<>();
        manager.aggregate(request, DIRECT, receiver(result));
        Length length = result.get(30, TimeUnit.SECONDS).get(DistanceRecord.DISTANCE_TOTAL);
        return length == null ? 0 : length.getInMeters();
    }

    private static DataOrigin garmin() {
        return new DataOrigin.Builder().setPackageName(GARMIN).build();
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

    static String post(String name, String token, JSONObject body) throws IOException {
        HttpURLConnection http = (HttpURLConnection) new URL(SERVER + name).openConnection();
        try {
            http.setConnectTimeout(15000);
            http.setReadTimeout(30000);
            http.setRequestMethod("POST");
            http.setDoOutput(true);
            http.setRequestProperty("content-type", "application/json");
            http.setRequestProperty("x-device-token", token);
            try (OutputStream out = http.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = http.getResponseCode();
            if (code != 200) throw new IOException("server " + code);
            try (InputStream in = http.getInputStream()) {
                return new String(in.readAllBytes(), StandardCharsets.UTF_8);
            }
        } finally {
            http.disconnect();
        }
    }
}

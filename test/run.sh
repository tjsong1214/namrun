set -u
OUT=""; N=0
say() { OUT="$OUT$* %0A"; N=$((N+1)); if [ $((N%3)) = 0 ]; then echo "::notice::$OUT"; OUT=""; fi; }
export JAVA_HOME="$JAVA_HOME_17_X64"
printf %s "$KEYSTORE_BASE64" | base64 -d > "$RUNNER_TEMP/k.p12"; export NAMRUN_KEYSTORE="$RUNNER_TEMP/k.p12"
sed -i "s/buildTypes {/buildTypes {\n debug { signingConfig signingConfigs.release }\n/; s/versionCode(.*/versionCode 1/" android/app/build.gradle
sed -i 's#https://tvipnuqykhlqhzkijhfo.supabase.co/functions/v1/#http://10.0.2.2:8099/#' android/app/src/main/java/club/namrun/app/Sync.java
sed -i 's/usesCleartextTraffic="false"/usesCleartextTraffic="true"/' android/app/src/main/AndroidManifest.xml
node test/server.mjs > /tmp/srv.log 2>&1 &
curl -fsSL -o /tmp/g.zip https://services.gradle.org/distributions/gradle-8.11.1-bin.zip; unzip -q /tmp/g.zip -d /tmp
(cd android && /tmp/gradle-8.11.1/bin/gradle --no-daemon :app:assembleDebug > /tmp/b.log 2>&1) || { grep -E 'error:|went wrong|> ' /tmp/b.log | head -9 | sed 's/^/::error::/'; exit 1; }
say "제작 성공"
sudo chmod 666 /dev/kvm; S="$ANDROID_HOME"; export PATH="$S/platform-tools:$S/emulator:$S/cmdline-tools/latest/bin:$PATH"
yes | sdkmanager "emulator" "platform-tools" "system-images;android-34;google_apis;x86_64" > /dev/null 2>&1
mkdir -p "$HOME/.android/avd"; export ANDROID_AVD_HOME="$HOME/.android/avd"
echo no | avdmanager create avd -n t -k "system-images;android-34;google_apis;x86_64" -d pixel_6 2>&1 | tail -2
emulator -avd t -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot > /tmp/e.log 2>&1 &
timeout 400 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done' || { say "부팅 실패 $(tail -3 /tmp/e.log | tr '\n' ' ')"; exit 1; }
sleep 15; adb root; sleep 5; adb wait-for-device; P=club.namrun.app
adb install android/app/build/outputs/apk/debug/app-debug.apk | tail -1
for x in android.permission.POST_NOTIFICATIONS android.permission.health.READ_EXERCISE android.permission.health.READ_DISTANCE; do adb shell pm grant $P $x; done
adb logcat -c; adb shell am start -W -n $P/.MainActivity | tail -2; sleep 12
js() { adb forward tcp:9222 localabstract:webview_devtools_remote_$(adb shell pidof $P | tr -d '\r') > /dev/null; node test/js.mjs "$1"; }
ui() { adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; adb shell cat /sdcard/u.xml | grep -o 'text="[^"]\+"' | tr '\n' ' ' | cut -c1-600; }
tap() { adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1; B=$(adb shell cat /sdcard/u.xml | grep -oE "text=\"($1)\"[^>]*bounds=\"\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]" | head -1 | grep -oE '[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+' | tr -c '0-9\n' ' '); set -- $B; [ $# -ge 4 ] && adb shell input tap $((($1+$3)/2)) $((($2+$4)/2)) || echo "못 찾음"; }
notes() { adb shell dumpsys notification --noredact | grep -A60 "pkg=$P" | grep -E 'android.(title|text)=' | tr -s ' ' | sort -u | tr '\n' ' '; }
say "앱 버전 $(js 'NamrunApp.version()')"
js "window.T=[];window.namrunLatest=n=>T.push(n);window.namrunUpdate=t=>T.push(t);NamrunApp.checkUpdate();NamrunApp.setReminder(true);1"; sleep 6
say "새 버전 확인 $(js 'JSON.stringify(T)')"; say "켰을 때 알림: $(notes)"
say "예약: $(adb shell dumpsys alarm | grep -A4 "$P/.Reminder\|tag=.*$P" | tr -s ' ' | tr '\n' ' ' | cut -c1-400)"
T64=$(printf 'a%.0s' $(seq 64)); js "NamrunApp.setToken('$T64');1" > /dev/null; sleep 6
say "작업 예약: $(adb shell dumpsys jobscheduler | grep -A12 "JOB.*$P/.SyncJob" | grep -E 'PERIODIC|JOB' | tr -s ' ' | tr '\n' ' ' | cut -c1-250)"
adb shell input keyevent HOME; sleep 2; adb shell cmd jobscheduler run -f $P 1; sleep 6; adb shell cmd jobscheduler run -f $P 1; sleep 6
say "정모 알림: $(notes)"; say "서버가 받은 요청: $(tr '\n' '|' < /tmp/srv.log | cut -c1-600)"
adb shell cmd statusbar expand-notifications; sleep 4; say "알림창1 $(ui)"; js 'window.stay=1' > /dev/null; tap '새 정모가 기록됐어요!'; sleep 6; say "정모 알림을 누른 뒤 $(adb shell dumpsys activity activities | grep -m1 topResumedActivity | tr -s ' ') / $(js 'typeof window.namrunMeet')"
adb shell cmd notification cancel_all > /dev/null 2>&1
adb shell settings put global auto_time 0; adb shell date -u 010313592027.40; sleep 40
say "일요일 23시 알림 ($(adb shell date -u)): $(notes)"
adb shell cmd statusbar expand-notifications; sleep 3; say "알림창 $(ui)"; tap '이번 주 결과가 나왔어요!'; sleep 5
say "누른 뒤 화면 $(adb shell dumpsys activity activities | grep -m1 topResumedActivity | tr -s ' ')"
adb shell am force-stop $P; adb shell date -u $(date -u +%m%d%H%M%Y.%S); sleep 2; adb shell am start -W -n $P/.MainActivity --es week 2026-12-28 | tail -1; sleep 10
say "처음 열릴 때 주소 $(js 'location.href')"
js "window.T=[];window.namrunUpdate=t=>T.push(t);NamrunApp.update();1"; sleep 3; say "허용 안내 $(ui)"; tap '설정 열기|설정 열기'; tap 'SETTINGS|설정 열기'; sleep 4; say "설정 화면 $(ui)"
tap 'Allow from this source'; sleep 3; adb shell input keyevent BACK; sleep 15
say "진행 $(js 'JSON.stringify(window.T)')"; say "설치 창 $(ui)"; tap 'Update|Install|UPDATE'; sleep 20
say "설치된 버전 $(adb shell dumpsys package $P | grep -m1 versionName | tr -s ' ') / 화면 $(ui)"
adb logcat -d | grep -A12 "FATAL EXCEPTION" | head -8 | sed 's/^/::warning::/'; echo "::notice::$OUT"; exit 0

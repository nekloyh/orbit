package app.orbit.thu;

import android.app.ActivityManager;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Process;
import android.os.SystemClock;
import android.view.Display;
import android.webkit.WebView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Plugin nhỏ của bộ thử v0.17 (SPEC-v0.14 mục 3). JS gọi qua registerPlugin('OrbitLab') trong src/app/labProbe.ts.
 *
 * timing(): đồng hồ elapsedRealtime lúc tiến trình bắt đầu (Process.getStartElapsedRealtime, API 24+) và lúc trả lời,
 * để JS đổi mốc "Tổng quan đã hiện" / "đã yên" sang thời gian khởi động nguội. firstInProcess chỉ đúng ở lần gọi đầu
 * trong tiến trình: tải lại trang không phải khởi động nguội.
 *
 * info(): phiên bản Android, WebView, RAM, tần số màn hình, cỡ chữ hệ thống và textZoom của WebView (C6, C7g).
 */
@CapacitorPlugin(name = "OrbitLab")
public class OrbitLabPlugin extends Plugin {

    private static boolean timingReported = false;

    @PluginMethod
    public void timing(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("processStart", Process.getStartElapsedRealtime());
        ret.put("now", SystemClock.elapsedRealtime());
        synchronized (OrbitLabPlugin.class) {
            ret.put("firstInProcess", !timingReported);
            timingReported = true;
        }
        long lastUpdate = 0;
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            lastUpdate = pi.lastUpdateTime;
        } catch (Exception ignored) {}
        ret.put("lastUpdateTime", lastUpdate);
        call.resolve(ret);
    }

    @PluginMethod
    public void info(PluginCall call) {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        ret.put("android", Build.VERSION.RELEASE);
        ret.put("sdk", Build.VERSION.SDK_INT);
        ret.put("model", Build.MANUFACTURER + " " + Build.MODEL);
        PackageInfo wv = WebView.getCurrentWebViewPackage();
        ret.put("webView", wv == null ? "" : wv.packageName + " " + wv.versionName);
        ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(mi);
        ret.put("totalRam", mi.totalMem);
        Display display = getActivity().getWindowManager().getDefaultDisplay();
        ret.put("displayHz", display.getRefreshRate());
        ret.put("fontScale", ctx.getResources().getConfiguration().fontScale);
        WebView web = getBridge().getWebView();
        getActivity()
            .runOnUiThread(() -> {
                ret.put("textZoom", web.getSettings().getTextZoom());
                call.resolve(ret);
            });
    }
}

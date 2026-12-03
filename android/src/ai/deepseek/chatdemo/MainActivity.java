package ai.deepseek.chatdemo;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Rect;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import android.view.DisplayCutout;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Single-activity WebView shell for the chat-demo SPA.
 *
 * <p>The bundle lives in {@code assets/www} but is served to the page as the
 * origin {@code http://localhost:8090/}: every request for that origin is
 * answered from APK assets in {@link #shouldInterceptRequest}, so the page sees
 * exactly the origin it was developed and CORS-tested against. No local HTTP
 * server and no network listener are involved.
 */
public class MainActivity extends Activity {

    private static final String TAG = "ChatDemo";

    /** Origin exposed to the web app (matches the verified dev server origin). */
    static final String ORIGIN = "http://localhost:8090";
    private static final String HOST = "localhost";
    private static final int PORT = 8090;

    /** Asset directory that contains dist/ contents. */
    private static final String ASSET_ROOT = "www";

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_STORAGE_PERMISSION = 1002;

    /** Web → native 的文本上限，与 src/services/chat/markdownExport.ts 的 16 MB 保持一致 */
    private static final int MAX_TEXT_FILE_BYTES = 16 * 1024 * 1024;

    /** 与 Web 端 --dsw-alias-bg-base 一致的应用底色 */
    private static final int BG_LIGHT = 0xFFFFFFFF;
    private static final int BG_DARK = 0xFF0F0F0F;

    private static final String PREFS = "chat_demo";
    private static final String PREF_DARK = "dark_theme";

    /**
     * 手势导航「返回」的左侧保留带：24dp 宽，按 200dp 一段沿整条左缘平铺。
     * <p>单个排除矩形的高度上限是 200dp（GESTURE_EXCLUSION_HEIGHT_DP），早期版本
     * 只放一段居中的带，带外的左缘起手仍然被系统返回手势吃掉，抽屉不跟随。现在
     * 从 y=0 起每 200dp 铺一段直到屏幕底部，覆盖整条左缘。
     * <p>注意：部分 Android 版本/ROM 还会限制每条边缘被排除的「总量」（常见仍是
     * 200dp），那种情况下平铺只是尽力而为，系统会静默忽略超出的矩形，不保证生效。
     * 页面侧再把可识别边缘放宽到 40px。
     */
    private static final int GESTURE_EXCLUSION_WIDTH_DP = 24;
    private static final int GESTURE_EXCLUSION_HEIGHT_DP = 200;

    private static final Map<String, String> MIME = new HashMap<>();
    private static final Map<String, String> TEXT_EXT = new HashMap<>();

    static {
        MIME.put("html", "text/html");
        MIME.put("htm", "text/html");
        MIME.put("js", "application/javascript");
        MIME.put("mjs", "application/javascript");
        MIME.put("css", "text/css");
        MIME.put("json", "application/json");
        MIME.put("webmanifest", "application/manifest+json");
        MIME.put("map", "application/json");
        MIME.put("txt", "text/plain");
        MIME.put("xml", "application/xml");
        MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("jpeg", "image/jpeg");
        MIME.put("gif", "image/gif");
        MIME.put("webp", "image/webp");
        MIME.put("ico", "image/x-icon");
        MIME.put("woff", "font/woff");
        MIME.put("woff2", "font/woff2");
        MIME.put("ttf", "font/ttf");
        MIME.put("otf", "font/otf");
        MIME.put("wasm", "application/wasm");
        MIME.put("mp3", "audio/mpeg");
        MIME.put("mp4", "video/mp4");
        MIME.put("pdf", "application/pdf");

        for (String ext : new String[] {"html", "htm", "js", "mjs", "css", "json",
                "webmanifest", "map", "txt", "xml", "svg"}) {
            TEXT_EXT.put(ext, "utf-8");
        }
    }

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;

    /** 手势排除矩形尺寸缓存（物理像素），由 density 换算一次 */
    private int gestureExclusionWidthPx;
    private int gestureExclusionHeightPx;

    /** 上次记录的左缘平铺矩形数量，仅在数量变化时打日志，避免布局抖动刷屏 */
    private int gestureExclusionRectCount;

    /** 最近一次 WindowInsets（系统栏与刘海安全区），供页面安全区变量使用 */
    private int insetTop;
    private int insetRight;
    private int insetBottom;
    private int insetLeft;
    private boolean insetsKnown;
    private int appliedImeBottom;
    private boolean darkTheme;

    /** 自动播报用的系统 TTS：首次朗读时初始化，退到后台或页面销毁时停止/关闭 */
    private TextToSpeech tts;
    private boolean ttsReady;
    private boolean ttsInitializing;
    /** 初始化完成前到达的朗读文本，只保留最新一条 */
    private String pendingSpeech;
    private String utteranceId = "";
    private int speechSerial;
    private volatile boolean speaking;

    /** 让内容延伸到系统栏和刘海后方，系统栏透明且去掉对比度遮罩。 */
    private void enableEdgeToEdge() {
        Window window = getWindow();
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
        } else {
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attributes);
        }
    }

    private boolean isSystemNight() {
        int mode = getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    /**
     * 状态栏/导航栏图标明暗跟随页面主题，窗口与 WebView 底色同步切换，
     * 避免系统栏透明后露出白色。主题偏好持久化，下次启动首帧直接使用。
     */
    private void applySystemBarAppearance(boolean dark) {
        darkTheme = dark;
        getSharedPreferences(PREFS, MODE_PRIVATE)
                .edit()
                .putBoolean(PREF_DARK, dark)
                .apply();
        int background = dark ? BG_DARK : BG_LIGHT;
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(dark ? 0 : mask, mask);
            }
        } else {
            int lightFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                lightFlags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            View decor = window.getDecorView();
            int flags = decor.getSystemUiVisibility();
            flags = dark ? (flags & ~lightFlags) : (flags | lightFlags);
            decor.setSystemUiVisibility(flags);
        }
        window.setBackgroundDrawable(new ColorDrawable(background));
        if (webView != null) {
            webView.setBackgroundColor(background);
        }
    }

    /**
     * 键盘是页面视口的真实底部：按物理像素缩短 WebView，而不是给它加内边距。
     *
     * <p>内边距只影响绘制，WebView 的布局视口仍是全高，固定/吸底的输入框会继续
     * 贴在键盘后面。改 LayoutParams 的 bottomMargin 会真正缩小 WebView，
     * Chromium 随之下调视口高度并派发 resize，页面自己完成重排。
     */
    private void applyImeBottom(int bottom) {
        if (webView == null) {
            return;
        }
        if (bottom < 0) {
            bottom = 0;
        }
        if (bottom == appliedImeBottom) {
            return;
        }
        appliedImeBottom = bottom;
        ViewGroup.LayoutParams params = webView.getLayoutParams();
        if (params instanceof ViewGroup.MarginLayoutParams) {
            ViewGroup.MarginLayoutParams margins = (ViewGroup.MarginLayoutParams) params;
            margins.setMargins(margins.leftMargin, margins.topMargin, margins.rightMargin, bottom);
            webView.setLayoutParams(margins);
            webView.requestLayout();
        }
    }

    /**
     * API 30 以下的立即回退：adjustResize 通常已经缩过窗口，此时可见区域和
     * 窗口高度相同，算出的额外遮挡为 0，不会二次上移；只有系统没有缩窗口时
     * 才按可见区域与窗口的差值补一次。
     */
    private void applyLegacyImeBottom(final int stableBottom) {
        final View decor = getWindow().getDecorView();
        decor.post(new Runnable() {
            @Override
            public void run() {
                if (webView == null) {
                    return;
                }
                Rect visible = new Rect();
                decor.getWindowVisibleDisplayFrame(visible);
                int covered = decor.getRootView().getHeight() - visible.bottom - stableBottom;
                applyImeBottom(Math.max(0, covered));
            }
        });
    }

    /** 记录系统栏与刘海安全区，变化时推送给页面。 */
    private void trackInsets(WindowInsets insets) {
        int top;
        int right;
        int bottom;
        int left;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Insets bars = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            top = bars.top;
            right = bars.right;
            bottom = bars.bottom;
            left = bars.left;
            // decorFitsSystemWindows=false 后系统不再为键盘调整窗口大小：
            // 由原生 WebView 高度变化（动画回调逐帧驱动）完成 adjustResize。
            int imeBottom = insets.getInsets(WindowInsets.Type.ime()).bottom;
            applyImeBottom(imeBottom);
            if (imeBottom > 0) {
                // 键盘覆盖导航栏时页面不再需要底部安全区。
                bottom = 0;
            }
        } else {
            // 旧版本没有 IME insets 动画，用稳定区避免把导航栏当成键盘。
            top = insets.getStableInsetTop();
            right = insets.getStableInsetRight();
            bottom = insets.getStableInsetBottom();
            left = insets.getStableInsetLeft();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                DisplayCutout cutout = insets.getDisplayCutout();
                if (cutout != null) {
                    top = Math.max(top, cutout.getSafeInsetTop());
                    right = Math.max(right, cutout.getSafeInsetRight());
                    bottom = Math.max(bottom, cutout.getSafeInsetBottom());
                    left = Math.max(left, cutout.getSafeInsetLeft());
                }
            }
            applyLegacyImeBottom(bottom);
        }
        if (insetsKnown
                && top == insetTop
                && right == insetRight
                && bottom == insetBottom
                && left == insetLeft) {
            return;
        }
        insetTop = top;
        insetRight = right;
        insetBottom = bottom;
        insetLeft = left;
        insetsKnown = true;
        pushInsetsToPage();
    }

    /**
     * 让系统手势导航（返回）避开 WebView 的整条左缘，使从左边缘任意高度起手的
     * 横向滑动都能作为普通触摸事件交给网页（抽屉手势）。
     *
     * <p>单个排除矩形高度上限 200dp，所以从 y=0 起按 200dp 一段平铺到屏幕底部。
     * 坐标是 WebView 的布局坐标；窗口全屏、WebView 与屏幕同宽，所以左缘就是屏幕
     * 左缘。布局尺寸、方向或 insets 变化后必须重新设置。WebView 在部分 ROM 上可能
     * 抛异常；手势排除只影响体验，失败时记录日志并继续。
     *
     * <p>另请注意：部分 Android 版本/ROM 对每条边缘排除的总量另有上限（常见仍是
     * 200dp），超出的矩形会被系统静默忽略——API 调用本身成功并不代表全部生效。
     */
    private void applyGestureExclusions() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || webView == null) {
            return;
        }
        int width = webView.getWidth();
        int height = webView.getHeight();
        if (width <= 0 || height <= 0) {
            return;
        }
        try {
            if (gestureExclusionWidthPx <= 0 || gestureExclusionHeightPx <= 0) {
                float density = getResources().getDisplayMetrics().density;
                if (!(density > 0f)) {
                    density = 1f;
                }
                gestureExclusionWidthPx = Math.round(GESTURE_EXCLUSION_WIDTH_DP * density);
                gestureExclusionHeightPx = Math.round(GESTURE_EXCLUSION_HEIGHT_DP * density);
            }
            int stripWidth = Math.min(gestureExclusionWidthPx, width);
            int stripHeight = Math.min(gestureExclusionHeightPx, height);
            if (stripWidth <= 0 || stripHeight <= 0) {
                return;
            }
            // 沿整条左缘平铺：y = 0, 200dp, 400dp, ... ，最后一段截到 height。
            List<Rect> rects = new ArrayList<>((height + stripHeight - 1) / stripHeight);
            for (int top = 0; top < height; top += stripHeight) {
                int bottom = Math.min(top + stripHeight, height);
                rects.add(new Rect(0, top, stripWidth, bottom));
            }
            webView.setSystemGestureExclusionRects(rects);
            if (gestureExclusionRectCount != rects.size()) {
                gestureExclusionRectCount = rects.size();
                Log.i(TAG, "left-edge gesture exclusion: " + rects.size()
                        + " x " + GESTURE_EXCLUSION_HEIGHT_DP + "dp rects"
                        + " (best-effort: ROM may cap the total excluded area per"
                        + " edge, and a successful call does not prove all rects applied)");
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "setSystemGestureExclusionRects failed", e);
        }
    }

    /**
     * WindowInsets 是物理像素，CSS px 是设备无关像素（dp），density 倍的关系。
     * 页面里 --safe-* 只能收到 CSS px，所以在这里换算一次；发出去的
     * window.__dsInsets 与 __dsApplyInsets(...) 用同一组值，避免两套单位。
     */
    private String cssInset(int physicalPx) {
        float density = getResources().getDisplayMetrics().density;
        if (!(density > 0f)) {
            density = 1f;
        }
        // Locale.US：小数点是 "."，直接拼进 JS 数组不会因本地化变成 ","
        return String.format(Locale.US, "%.2f", Math.max(0f, physicalPx / density));
    }

    /** 把安全区写入页面：window.__dsApplyInsets 同步更新 --safe-* CSS 变量。 */
    private void pushInsetsToPage() {
        if (webView == null) {
            return;
        }
        String values = cssInset(insetTop) + ","
                + cssInset(insetRight) + ","
                + cssInset(insetBottom) + ","
                + cssInset(insetLeft);
        webView.evaluateJavascript(
                "window.__dsInsets=[" + values + "];"
                        + "if(window.__dsApplyInsets){window.__dsApplyInsets(" + values + ");}",
                null);
    }

    /** 初始化系统 TTS（只做一次）；期间到达的文本在就绪后立即朗读。 */
    private void ensureTts(String text) {
        pendingSpeech = text;
        if (ttsReady && tts != null) {
            startUtterance(text);
            return;
        }
        if (ttsInitializing) {
            return;
        }
        ttsInitializing = true;
        tts = new TextToSpeech(getApplicationContext(), new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int status) {
                ttsInitializing = false;
                if (status != TextToSpeech.SUCCESS || tts == null) {
                    Log.w(TAG, "TextToSpeech init failed: " + status);
                    pendingSpeech = null;
                    speaking = false;
                    tts = null;
                    return;
                }
                // 中文优先，设备没有中文语音包时用系统默认语言
                int language = tts.setLanguage(Locale.SIMPLIFIED_CHINESE);
                if (language == TextToSpeech.LANG_MISSING_DATA
                        || language == TextToSpeech.LANG_NOT_SUPPORTED) {
                    language = tts.setLanguage(Locale.getDefault());
                }
                if (language == TextToSpeech.LANG_MISSING_DATA
                        || language == TextToSpeech.LANG_NOT_SUPPORTED) {
                    Log.w(TAG, "no usable TTS language, speech may be silent");
                }
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String id) {
                        speaking = true;
                    }

                    @Override
                    public void onDone(String id) {
                        if (id.equals(utteranceId)) {
                            speaking = false;
                        }
                    }

                    @Override
                    public void onError(String id) {
                        if (id.equals(utteranceId)) {
                            speaking = false;
                        }
                    }

                    @Override
                    public void onStop(String id, boolean interrupted) {
                        speaking = false;
                    }
                });
                ttsReady = true;
                String queued = pendingSpeech;
                pendingSpeech = null;
                if (queued != null) {
                    startUtterance(queued);
                }
            }
        });
    }

    private void startUtterance(String text) {
        if (!ttsReady || tts == null) {
            pendingSpeech = text;
            return;
        }
        utteranceId = "auto-read-" + (++speechSerial);
        speaking = true;
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
                == TextToSpeech.ERROR) {
            speaking = false;
            Log.w(TAG, "TextToSpeech.speak failed");
        }
    }

    /** 停止朗读但保留引擎，下次朗读无需重新初始化 */
    private void stopSpeech() {
        speaking = false;
        pendingSpeech = null;
        if (tts != null) {
            try {
                tts.stop();
            } catch (RuntimeException e) {
                Log.w(TAG, "TextToSpeech.stop failed", e);
            }
        }
    }

    private void shutdownTts() {
        stopSpeech();
        if (tts != null) {
            try {
                tts.shutdown();
            } catch (RuntimeException e) {
                Log.w(TAG, "TextToSpeech.shutdown failed", e);
            }
            tts = null;
        }
        ttsReady = false;
        ttsInitializing = false;
    }

    /** 页面主题变化时更新系统栏图标与底色。 */
    private final class ThemeBridge {
        @JavascriptInterface
        public void setDark(final boolean dark) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applySystemBarAppearance(dark);
                }
            });
        }

        /**
         * 自动播报：把网页整理好的纯文本交给系统 TTS 朗读。
         *
         * <p>中文优先（zh-CN），设备不支持时退回默认语言；TTS 引擎首次调用时才初始化，
         * 不申请任何权限。长文本先按 JS 侧规则截断，这里再用系统上限兜底。
         */
        @JavascriptInterface
        public void speak(final String text) {
            if (text == null || text.trim().isEmpty()) {
                return;
            }
            final int limit = TextToSpeech.getMaxSpeechInputLength();
            final String speech = text.length() > limit ? text.substring(0, limit) : text;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    ensureTts(speech);
                }
            });
        }

        /** 停止当前朗读（再次点击喇叭、关闭自动播报、切换会话或发送新消息） */
        @JavascriptInterface
        public void stopSpeaking() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    stopSpeech();
                }
            });
        }

        /** 是否正在朗读；网页按它把按钮状态收回到「已停止」 */
        @JavascriptInterface
        public boolean isSpeaking() {
            return speaking;
        }

        /**
         * 将网页导出的文本写入共享存储 Download/termux。
         *
         * <p>返回值是 JSON 字符串（JavascriptInterface 只能同步返回基本类型）：
         * {@code {"ok":true,"path":"Download/termux/x.md"}} 或 {@code {"ok":false,"error":"..."}}。
         * API 29+ 通过 MediaStore 写入，无需权限；API 24-28 需要 WRITE_EXTERNAL_STORAGE，
         * 未授权时发起一次系统授权并返回错误，用户授权后重试即可。文件已存在时由系统
         * （MediaStore）或本地编号后缀避免覆盖。
         */
        @JavascriptInterface
        public String saveTextFile(String name, String mime, String content) {
            try {
                byte[] data = content == null
                        ? new byte[0]
                        : content.getBytes(StandardCharsets.UTF_8);
                if (data.length > MAX_TEXT_FILE_BYTES) {
                    return bridgeError("File is " + data.length + " bytes; limit is "
                            + MAX_TEXT_FILE_BYTES + " bytes");
                }
                String fileName = sanitizeFileName(name);
                String type = mime == null || mime.trim().isEmpty()
                        ? "text/markdown"
                        : mime.trim();
                String path = saveToDownloads(fileName, type, data);
                JSONObject result = new JSONObject();
                result.put("ok", true);
                result.put("path", path);
                return result.toString();
            } catch (StoragePermissionMissingException e) {
                requestStoragePermission();
                return bridgeError("Storage permission is required on this Android version; "
                        + "grant it and export again");
            } catch (Exception e) {
                Log.e(TAG, "saveTextFile failed", e);
                String message = e.getMessage();
                return bridgeError(message != null ? message : e.getClass().getSimpleName());
            }
        }
    }

    /** 只影响导出文件名的保留字符；路径分隔符被替换，不能逃出 Download/termux */
    static String sanitizeFileName(String name) {
        String value = name == null ? "" : name;
        value = value.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f\\x7f]", "-");
        value = value.replaceAll("\\s+", "-");
        value = value.replaceAll("-{2,}", "-");
        value = value.replaceAll("^[-.]+|[-.]+$", "");
        if (value.length() > 120) {
            value = value.substring(0, 120);
        }
        return value.isEmpty() ? "chat.md" : value;
    }

    private static final class StoragePermissionMissingException extends Exception {}

    private static String bridgeError(String message) {
        try {
            JSONObject result = new JSONObject();
            result.put("ok", false);
            result.put("error", message);
            return result.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"export failed\"}";
        }
    }

    /** 共享 Downloads/termux；API 29+ 走 MediaStore，旧版本写公共目录（需权限） */
    private String saveToDownloads(String name, String mime, byte[] data) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return saveViaMediaStore(name, mime, data);
        }
        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            throw new StoragePermissionMissingException();
        }
        File dir = new File(Environment.getExternalStoragePublicDirectory(
                Environment.DIRECTORY_DOWNLOADS), "termux");
        if (!dir.isDirectory() && !dir.mkdirs()) {
            throw new IOException("cannot create " + dir.getAbsolutePath());
        }
        File target = uniqueFile(dir, name);
        try (FileOutputStream out = new FileOutputStream(target)) {
            out.write(data);
        }
        return "Download/termux/" + target.getName();
    }

    private String saveViaMediaStore(String name, String mime, byte[] data) throws Exception {
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                Environment.DIRECTORY_DOWNLOADS + "/termux");
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) {
            throw new IOException("MediaStore did not create a download entry");
        }
        try {
            OutputStream out = getContentResolver().openOutputStream(uri, "w");
            if (out == null) {
                throw new IOException("MediaStore returned no output stream");
            }
            try {
                out.write(data);
            } finally {
                out.close();
            }
            ContentValues published = new ContentValues();
            published.put(MediaStore.MediaColumns.IS_PENDING, 0);
            getContentResolver().update(uri, published, null, null);
        } catch (Exception e) {
            getContentResolver().delete(uri, null, null);
            throw e;
        }
        return "Download/termux/" + queryDisplayName(uri, name);
    }

    /** MediaStore 遇到重名会自动加 " (1)"，上报实际落盘的文件名 */
    private String queryDisplayName(Uri uri, String fallback) {
        try (Cursor cursor = getContentResolver().query(uri,
                new String[] {MediaStore.MediaColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                if (name != null && !name.isEmpty()) {
                    return name;
                }
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "cannot read saved download name", e);
        }
        return fallback;
    }

    @SuppressWarnings("deprecation")
    private static File uniqueFile(File dir, String name) {
        File file = new File(dir, name);
        int dot = name.lastIndexOf('.');
        String stem = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : "";
        for (int index = 1; file.exists() && index < 1000; index++) {
            file = new File(dir, stem + " (" + index + ")" + extension);
        }
        return file;
    }

    private void requestStoragePermission() {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                requestPermissions(new String[] {Manifest.permission.WRITE_EXTERNAL_STORAGE},
                        REQ_STORAGE_PERMISSION);
            }
        });
    }

    /**
     * API 30+：键盘动画每一帧都把当前 IME inset 交给 WebView 布局，
     * 输入框随键盘平滑移动；更老的版本由 {@link #applyLegacyImeBottom} 立即处理。
     */
    private void installImeAnimation() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            return;
        }
        ImeAnimationSupport.install(getWindow().getDecorView(),
                new ImeAnimationSupport.Listener() {
                    @Override
                    public void onImeBottom(int bottom) {
                        applyImeBottom(bottom);
                    }
                });
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        enableEdgeToEdge();
        setContentView(R.layout.activity_main);

        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        darkTheme = prefs.getBoolean(PREF_DARK, isSystemNight());

        webView = findViewById(R.id.webview);
        webView.setBackgroundColor(darkTheme ? BG_DARK : BG_LIGHT);
        applySystemBarAppearance(darkTheme);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setWebViewClient(new AssetWebViewClient());
        webView.setWebChromeClient(new DemoChromeClient());
        webView.addJavascriptInterface(new ThemeBridge(), "ChatDemoNative");
        getWindow().getDecorView().setOnApplyWindowInsetsListener(
                new View.OnApplyWindowInsetsListener() {
                    @Override
                    public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                        trackInsets(insets);
                        return insets;
                    }
                });
        installImeAnimation();
        // 手势导航排除矩形依赖 WebView 尺寸：首帧、旋转/分屏等布局变化后重新设置。
        webView.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int left, int top, int right, int bottom,
                                       int oldLeft, int oldTop, int oldRight, int oldBottom) {
                if (right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop) {
                    applyGestureExclusions();
                }
            }
        });
        webView.post(new Runnable() {
            @Override
            public void run() {
                applyGestureExclusions();
            }
        });
        // 仅在 debuggable 构建下开启 WebView 调试；release APK 禁止（会泄露 localStorage 中的 API key）
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(ORIGIN + "/");
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        // 退到后台不再继续朗读，返回应用后需要重新由网页触发
        stopSpeech();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // 键盘或对话框关闭后部分系统会重置系统栏标志，API 30 以下重新应用一次。
        if (hasFocus && Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            enableEdgeToEdge();
            applySystemBarAppearance(darkTheme);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // Manifest 声明自行处理方向/尺寸变化：布局稳定后按新尺寸重设手势排除矩形。
        if (webView != null) {
            webView.post(new Runnable() {
                @Override
                public void run() {
                    gestureExclusionWidthPx = 0;
                    gestureExclusionHeightPx = 0;
                    applyGestureExclusions();
                }
            });
        }
    }

    @Override
    protected void onDestroy() {
        shutdownTts();
        if (webView != null) {
            ViewGroup parent = (ViewGroup) webView.getParent();
            if (parent != null) {
                parent.removeView(webView);
            }
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            if (filePathCallback != null) {
                Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
                filePathCallback.onReceiveValue(result);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private static boolean isAppOrigin(Uri uri) {
        if (uri == null || !"http".equals(uri.getScheme())) {
            return false;
        }
        if (!HOST.equals(uri.getHost())) {
            return false;
        }
        int port = uri.getPort();
        return port == PORT || port == -1;
    }

    /**
     * Resolves a URL path to a safe asset path. Returns null for traversal and
     * for path segments that cannot legally exist in assets.
     */
    static String assetPathFor(String rawPath) {
        if (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath)) {
            return "index.html";
        }
        String[] parts = rawPath.split("/");
        StringBuilder out = new StringBuilder();
        for (String part : parts) {
            if (part.isEmpty() || ".".equals(part)) {
                continue;
            }
            if ("..".equals(part)) {
                return null;
            }
            if (out.length() > 0) {
                out.append('/');
            }
            out.append(part);
        }
        if (out.length() == 0 || rawPath.endsWith("/")) {
            if (out.length() > 0) {
                out.append('/');
            }
            out.append("index.html");
        }
        return out.toString();
    }

    private static String extensionOf(String path) {
        int slash = path.lastIndexOf('/');
        int dot = path.lastIndexOf('.');
        if (dot <= slash) {
            return "";
        }
        return path.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static boolean isText(String path) {
        return TEXT_EXT.containsKey(extensionOf(path));
    }

    private static String mimeOf(String path) {
        String mime = MIME.get(extensionOf(path));
        return mime != null ? mime : "application/octet-stream";
    }

    private WebResourceResponse openAsset(String path, boolean mainFrame) {
        String assetPath = assetPathFor(path);
        if (assetPath == null) {
            return notFound();
        }
        AssetManager assets = getAssets();
        InputStream stream = null;
        try {
            stream = assets.open(ASSET_ROOT + "/" + assetPath);
        } catch (IOException e) {
            Log.w(TAG, "asset miss: " + assetPath);
        }
        if (stream == null) {
            // SPA fallback: navigations to unknown routes get index.html, and
            // extension-less paths are treated as routes as well. Anything
            // that looks like a real asset gets a 404 instead of HTML.
            boolean routeLike = extensionOf(assetPath).isEmpty();
            if (mainFrame || routeLike) {
                try {
                    stream = assets.open(ASSET_ROOT + "/index.html");
                    assetPath = "index.html";
                } catch (IOException e) {
                    Log.e(TAG, "index.html missing from assets", e);
                    return notFound();
                }
            } else {
                return notFound();
            }
        }

        String encoding = isText(assetPath) ? "utf-8" : null;
        WebResourceResponse response =
                new WebResourceResponse(mimeOf(assetPath), encoding, stream);
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        headers.put("Access-Control-Allow-Origin", "*");
        response.setResponseHeaders(headers);
        return response;
    }

    private static WebResourceResponse notFound() {
        WebResourceResponse response = new WebResourceResponse(
                "text/plain",
                "utf-8",
                new ByteArrayInputStream("404 Not Found".getBytes(StandardCharsets.UTF_8)));
        response.setStatusCodeAndReasonPhrase(404, "Not Found");
        return response;
    }

    private final class AssetWebViewClient extends WebViewClient {
        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            // 页面脚本已应用主题；以页面为准同步系统栏图标，并补推一次安全区。
            if (insetsKnown) {
                pushInsetsToPage();
            }
            view.evaluateJavascript(
                    "document.body.classList.contains('dark')",
                    new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            applySystemBarAppearance("true".equals(value));
                        }
                    });
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view,
                                                          WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!isAppOrigin(uri)) {
                return null;
            }
            return openAsset(uri.getPath(), request.isForMainFrame());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (isAppOrigin(uri)) {
                return false;
            }
            String scheme = uri.getScheme();
            if ("http".equals(scheme) || "https".equals(scheme)
                    || "mailto".equals(scheme) || "tel".equals(scheme)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "No app can open this link",
                            Toast.LENGTH_SHORT).show();
                }
                return true;
            }
            return false;
        }
    }

    private final class DemoChromeClient extends WebChromeClient {
        @Override
        public boolean onConsoleMessage(ConsoleMessage message) {
            Log.d(TAG, message.message() + " @" + message.sourceId() + ":" + message.lineNumber());
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(null);
            }
            filePathCallback = callback;
            Intent intent;
            try {
                intent = params.createIntent();
            } catch (RuntimeException e) {
                filePathCallback = null;
                return false;
            }
            if (intent == null) {
                filePathCallback = null;
                return false;
            }
            try {
                startActivityForResult(intent, REQ_FILE_CHOOSER);
                return true;
            } catch (ActivityNotFoundException e) {
                filePathCallback = null;
                return false;
            }
        }
    }
}
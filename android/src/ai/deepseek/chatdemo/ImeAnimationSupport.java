package ai.deepseek.chatdemo;

import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsAnimation;

import java.util.List;

/**
 * API 30+ 的 IME 动画桥。
 *
 * <p>单独成类，确保 Android 11 以下的设备不会加载 {@link WindowInsetsAnimation}
 * （该版本没有这个类）。MainActivity 只在 SDK_INT >= R 时引用本类。
 *
 * <p>回调注册在 decor view 上并使用 DISPATCH_MODE_CONTINUE_ON_SUBTREE：
 * 动画每一帧给出的 {@code insets} 是插值后的 IME 高度，交给外壳去改
 * WebView 的 bottomMargin，页面视口随键盘逐帧收缩。
 */
final class ImeAnimationSupport {

    interface Listener {
        /** @param bottom 当前帧的 IME 遮挡高度，物理像素 */
        void onImeBottom(int bottom);
    }

    private ImeAnimationSupport() {
    }

    static void install(final View decor, final Listener listener) {
        decor.setWindowInsetsAnimationCallback(
                new WindowInsetsAnimation.Callback(
                        WindowInsetsAnimation.Callback.DISPATCH_MODE_CONTINUE_ON_SUBTREE) {
                    @Override
                    public WindowInsets onProgress(WindowInsets insets,
                                                   List<WindowInsetsAnimation> animations) {
                        for (int i = 0; i < animations.size(); i++) {
                            WindowInsetsAnimation animation = animations.get(i);
                            if ((animation.getTypeMask() & WindowInsets.Type.ime()) != 0) {
                                listener.onImeBottom(
                                        insets.getInsets(WindowInsets.Type.ime()).bottom);
                                break;
                            }
                        }
                        return insets;
                    }

                    @Override
                    public void onEnd(WindowInsetsAnimation animation) {
                        if ((animation.getTypeMask() & WindowInsets.Type.ime()) == 0) {
                            return;
                        }
                        // 动画可能被取消/中断，以窗口最终 insets 为准。
                        WindowInsets root = decor.getRootWindowInsets();
                        listener.onImeBottom(root == null
                                ? 0
                                : root.getInsets(WindowInsets.Type.ime()).bottom);
                    }
                });
    }
}
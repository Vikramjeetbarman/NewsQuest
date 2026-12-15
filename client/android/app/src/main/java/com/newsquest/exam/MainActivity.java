package com.newsquest.exam;

import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.util.function.Consumer;

public class MainActivity extends BridgeActivity {

    private Consumer<Integer> screenRecordingCallback;
    private boolean recordingCallbackRegistered = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        enableScreenProtection();
        super.onCreate(savedInstanceState);
        enableScreenProtection();
        EdgeToEdge.enable(this);
    }

    @Override
    public void onStart() {
        super.onStart();
        enableScreenProtection();
        registerScreenRecordingMonitor();
    }

    @Override
    public void onResume() {
        super.onResume();
        enableScreenProtection();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableScreenProtection();
        }
    }

    @Override
    public void onStop() {
        unregisterScreenRecordingMonitor();
        super.onStop();
    }

    /** Enforces FLAG_SECURE to block OS screenshots, screen recording, casting, and screen sharing. */
    private void enableScreenProtection() {
        Window window = getWindow();
        if (window != null) {
            window.setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            );
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            setRecentsScreenshotEnabled(false);
        }
    }

    private void registerScreenRecordingMonitor() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM || recordingCallbackRegistered) {
            return;
        }
        try {
            if (screenRecordingCallback == null) {
                screenRecordingCallback = state -> {
                    boolean active = state == WindowManager.SCREEN_RECORDING_STATE_VISIBLE;
                    notifyWebScreenRecording(active);
                };
            }
            int initialState = getWindowManager().addScreenRecordingCallback(
                getMainExecutor(),
                screenRecordingCallback
            );
            recordingCallbackRegistered = true;
            screenRecordingCallback.accept(initialState);
        } catch (Throwable ignored) {
            recordingCallbackRegistered = false;
        }
    }

    private void unregisterScreenRecordingMonitor() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM || !recordingCallbackRegistered || screenRecordingCallback == null) {
            return;
        }
        try {
            getWindowManager().removeScreenRecordingCallback(screenRecordingCallback);
        } catch (Throwable ignored) {
        } finally {
            recordingCallbackRegistered = false;
        }
    }

    private void notifyWebScreenRecording(boolean active) {
        runOnUiThread(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    String script = "window.dispatchEvent(new CustomEvent('newsquest:screen-recording',{detail:{active:" + active + "}}));";
                    getBridge().getWebView().evaluateJavascript(script, null);
                }
            } catch (Throwable ignored) {
            }
        });
    }
}

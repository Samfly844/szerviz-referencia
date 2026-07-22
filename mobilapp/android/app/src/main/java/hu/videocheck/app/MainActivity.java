package hu.videocheck.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;

import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int RUNTIME_PERMISSIONS_REQUEST = 1234;
    private static final String[] REQUIRED_PERMISSIONS = new String[] {
        Manifest.permission.CAMERA,
        Manifest.permission.RECORD_AUDIO,
        Manifest.permission.MODIFY_AUDIO_SETTINGS
    };

    // A WebView-től érkezett függő permission kérés (a runtime permission engedélyezése után válaszolunk)
    private PermissionRequest pendingPermissionRequest = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // WebChromeClient override: a WebView-ből (JS getUserMedia) érkező permission kérést
        // futáskor (lazy) intézzük el — csak akkor jelenik meg system dialog, amikor a user
        // a kamera funkciót akarja használni vagy ha az app proaktívan warm-up-ot hív
        // a sikeres bejelentkezés után.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setWebChromeClient(new WebChromeClient() {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> handleWebPermissionRequest(request));
                }
            });
        }
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        // Ha az app szintű runtime permission már megvan → azonnal engedélyezzük a WebView-nek
        if (hasAllRuntimePermissions()) {
            request.grant(request.getResources());
            return;
        }
        // Egyébként kérjük be a runtime permission-t (system dialog felugrik), majd
        // az onRequestPermissionsResult-ban válaszolunk a WebView-nek
        pendingPermissionRequest = request;
        ActivityCompat.requestPermissions(this, REQUIRED_PERMISSIONS, RUNTIME_PERMISSIONS_REQUEST);
    }

    private boolean hasAllRuntimePermissions() {
        for (String perm : REQUIRED_PERMISSIONS) {
            if (ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
        }
        return true;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == RUNTIME_PERMISSIONS_REQUEST && pendingPermissionRequest != null) {
            boolean allGranted = true;
            for (int r : grantResults) {
                if (r != PackageManager.PERMISSION_GRANTED) { allGranted = false; break; }
            }
            if (allGranted) {
                pendingPermissionRequest.grant(pendingPermissionRequest.getResources());
            } else {
                pendingPermissionRequest.deny();
            }
            pendingPermissionRequest = null;
        }
    }
}

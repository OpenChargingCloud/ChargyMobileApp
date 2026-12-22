package cloud.charging.open.plugins.savefile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.Base64;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;
import org.json.JSONException;

import java.io.IOException;
import java.io.OutputStream;

/**
 * Saves a file where the user wants it, through the system's own "save as" dialog.
 * That dialog needs no storage permission: Android grants access to the one chosen document.
 */
public final class ChargySaveFile extends CordovaPlugin {

    private static final int CREATE_DOCUMENT_REQUEST = 1;

    private CallbackContext pendingCallback;
    private byte[]          pendingData;

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext callbackContext) throws JSONException {
        if (!"save".equals(action)) {
            return false;
        }

        String fileName = args.getString(0);
        String base64   = args.getString(1);

        cordova.getThreadPool().execute(() -> {
            byte[] data;
            try {
                data = Base64.decode(base64, Base64.DEFAULT);
            }
            catch (IllegalArgumentException exception) {
                callbackContext.error("The file data is not valid base64.");
                return;
            }
            cordova.getActivity().runOnUiThread(() -> askForDocument(fileName, data, callbackContext));
        });
        return true;
    }

    private void askForDocument(String fileName, byte[] data, CallbackContext callbackContext) {
        if (pendingCallback != null) {
            callbackContext.error("Another file is being saved.");
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        // Not the real media type: for a known one Android appends the usual extension to the
        // name, which turns "verification.vep" into "verification.vep.zip".
        intent.setType("application/octet-stream");
        intent.putExtra(Intent.EXTRA_TITLE, fileName);

        pendingCallback = callbackContext;
        pendingData     = data;

        try {
            cordova.startActivityForResult(this, intent, CREATE_DOCUMENT_REQUEST);
        }
        catch (ActivityNotFoundException exception) {
            pendingCallback = null;
            pendingData     = null;
            callbackContext.error("This device offers no dialog for saving files.");
        }
    }

    /**
     * Android stopped the app while the dialog was open. The data is gone, so the answer that
     * follows can only clean up; see onActivityResult.
     */
    @Override
    public void onRestoreStateForActivityResult(Bundle state, CallbackContext callbackContext) {
        pendingCallback = callbackContext;
        pendingData     = null;
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent intent) {
        if (requestCode != CREATE_DOCUMENT_REQUEST || pendingCallback == null) {
            return;
        }

        CallbackContext callback = pendingCallback;
        byte[]          data     = pendingData;
        pendingCallback = null;
        pendingData     = null;

        Uri uri = resultCode == Activity.RESULT_OK && intent != null ? intent.getData() : null;
        if (uri == null) {
            callback.success("cancelled");
            return;
        }

        ContentResolver resolver = cordova.getContext().getContentResolver();
        cordova.getThreadPool().execute(() -> {
            try {
                if (data == null) {
                    throw new IOException("The app was stopped while the dialog was open.");
                }
                try (OutputStream output = resolver.openOutputStream(uri, "wt")) {
                    if (output == null) {
                        throw new IOException("Android did not provide a writable data stream.");
                    }
                    output.write(data);
                }
                callback.success("saved");
            }
            catch (IOException | RuntimeException exception) {
                deleteQuietly(resolver, uri);
                String detail = exception.getMessage();
                callback.error(detail == null ? "The file could not be written." : detail);
            }
        });
    }

    /** The dialog has already created the document. An empty or partial one must not look like a report. */
    private void deleteQuietly(ContentResolver resolver, Uri uri) {
        try {
            DocumentsContract.deleteDocument(resolver, uri);
        }
        catch (Exception ignored) {
            // The original failure is what the user needs to see.
        }
    }
}

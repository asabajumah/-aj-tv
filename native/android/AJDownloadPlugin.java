package top.asabajumah.ajradiotv;

import android.app.DownloadManager;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import java.io.File;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AJDownload")
public class AJDownloadPlugin extends Plugin {
    private DownloadManager manager() {
        return (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    }

    @PluginMethod
    public void enqueue(PluginCall call) {
        String url = call.getString("url", "");
        String fileName = call.getString("fileName", "AJ-TV-download.mp4");
        if (url == null || !url.startsWith("https://")) {
            call.reject("A secure HTTPS download URL is required.");
            return;
        }
        fileName = fileName == null ? "AJ-TV-download.mp4" : fileName.replaceAll("[^A-Za-z0-9._ -]", "_");
        File folder = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "AJ TV");
        if (!folder.exists() && !folder.mkdirs()) {
            call.reject("Could not create the Downloads/AJ TV folder.");
            return;
        }
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle(fileName);
            request.setDescription("AJ TV download");
            request.setMimeType("video/mp4");
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "AJ TV/" + fileName);
            long id = manager().enqueue(request);
            JSObject result = new JSObject();
            result.put("id", String.valueOf(id));
            result.put("folder", "Downloads/AJ TV");
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not start the download: " + error.getMessage());
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        String rawId = call.getString("id", "");
        if (rawId == null || rawId.isEmpty()) {
            call.reject("Download ID is required.");
            return;
        }
        Cursor cursor = null;
        try {
            long id = Long.parseLong(rawId);
            cursor = manager().query(new DownloadManager.Query().setFilterById(id));
            JSObject result = new JSObject();
            if (cursor == null || !cursor.moveToFirst()) {
                result.put("state", "missing");
                call.resolve(result);
                return;
            }
            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
            long done = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
            long total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
            String state = "queued";
            if (status == DownloadManager.STATUS_RUNNING) state = "downloading";
            else if (status == DownloadManager.STATUS_PAUSED) state = "paused";
            else if (status == DownloadManager.STATUS_SUCCESSFUL) state = "complete";
            else if (status == DownloadManager.STATUS_FAILED) state = "failed";
            result.put("state", state);
            result.put("bytes", done);
            result.put("totalBytes", total);
            result.put("percent", total > 0 ? Math.min(100, Math.round((done * 100.0) / total)) : 0);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not read download progress: " + error.getMessage());
        } finally {
            if (cursor != null) cursor.close();
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String rawId = call.getString("id", "");
        if (rawId == null || rawId.isEmpty()) {
            call.reject("Download ID is required.");
            return;
        }
        try {
            long id = Long.parseLong(rawId);
            manager().remove(id);
            JSObject result = new JSObject();
            result.put("cancelled", true);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not cancel this download: " + error.getMessage());
        }
    }
}

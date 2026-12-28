package si.killreel.app;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.*;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;

public class Main extends Activity {
    // novo ime repozitorija ima prednost, staro velja do preimenovanja
    private static final String[] SOURCES = {"https://raw.githubusercontent.com/lutalica773/killreel/main/",
        "https://raw.githubusercontent.com/lutalica773/claude-video/main/"};
    private static final int WEB = 25;   // razlicica vgrajene strani
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private RandomAccessFile out;
    private File temp;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        temp = new File(getCacheDir(), "export.mp4");
        temp.delete();
        // posodobitev, ki se prejsnjic ni zagnala, se zavrze
        if (new File(dir(), "pending").exists() && new File(dir(), "tried").exists()) clear(dir());
        else if (new File(dir(), "pending").exists()) touch("tried");
        web = new WebView(this);
        web.setBackgroundColor(0xff000000);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);   // shrani naslov in PIN
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!"app.local".equals(u.getHost())) return null;
                String p = u.getPath().substring(1);
                if (!p.equals("index.html") && !p.equals("app.js")) p = "index.html";
                try {
                    InputStream in = version(dir()) > WEB ? new FileInputStream(new File(dir(), p)) : getAssets().open(p);
                    return new WebResourceResponse(p.endsWith(".js") ? "text/javascript" : "text/html", "utf-8", in);
                } catch (IOException e) { return null; }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !url.startsWith("https://app.local/");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                try {
                    Intent pick = p.createIntent();
                    if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(pick, 1);
                } catch (Exception e) { picker = null; return false; }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("https://app.local/index.html");
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == 1 && picker != null) {
            Uri[] chosen = WebChromeClient.FileChooserParams.parseResult(res, data);
            if (res == RESULT_OK && data != null && data.getClipData() != null) {
                chosen = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < chosen.length; i++) chosen[i] = data.getClipData().getItemAt(i).getUri();
            }
            picker.onReceiveValue(chosen);
            picker = null;
        }
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.wasOpen=document.body.classList.contains('open');document.getElementById('close').click()", null);
        web.evaluateJavascript("window.wasOpen", new ValueCallback<String>() {
            @Override public void onReceiveValue(String open) { if (!"true".equals(open)) moveTaskToBack(true); }
        });
    }

    // ikona namescene igre: samo prikaz na tem telefonu
    private String iconOf(String want) {
        try {
            android.content.pm.PackageManager pm = getPackageManager();
            Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            for (android.content.pm.ResolveInfo app : pm.queryIntentActivities(main, 0)) {
                String label = app.loadLabel(pm).toString().toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z]", "");
                if (!label.contains(want)) continue;
                android.graphics.Bitmap bmp = android.graphics.Bitmap.createBitmap(144, 144, android.graphics.Bitmap.Config.ARGB_8888);
                android.graphics.drawable.Drawable icon = app.loadIcon(pm);
                icon.setBounds(0, 0, 144, 144);
                icon.draw(new android.graphics.Canvas(bmp));
                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, out);
                return "data:image/png;base64," + android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP);
            }
        } catch (Exception e) { return ""; }
        return "";
    }

    private File dir() { return new File(getFilesDir(), "web"); }

    private void touch(String name) {
        try { new FileOutputStream(new File(dir(), name)).close(); } catch (IOException ignored) { }
    }

    private static void clear(File d) {
        File[] files = d.listFiles();
        if (files != null) for (File f : files) f.delete();
        d.delete();
    }

    private static int version(File d) {
        try {
            BufferedReader r = new BufferedReader(new FileReader(new File(d, "version.txt")));
            try { return Integer.parseInt(r.readLine().trim()); } finally { r.close(); }
        } catch (Exception e) { return 0; }
    }

    private static void download(String url, File to) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(false);
        if (c.getResponseCode() != 200) throw new IOException("odgovor " + c.getResponseCode());
        InputStream in = c.getInputStream();
        OutputStream os = new FileOutputStream(to);
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
        os.close();
        in.close();
    }

    private void say(final String msg) {
        runOnUiThread(new Runnable() {
            @Override public void run() { web.evaluateJavascript("updated('" + msg + "')", null); }
        });
    }

    class Bridge {
        @JavascriptInterface public String gameIcon(String name) { return iconOf(name); }
        @JavascriptInterface public void ready() {
            new File(dir(), "pending").delete();
            new File(dir(), "tried").delete();
        }
        @JavascriptInterface public void update() {
            new Thread() {
                @Override public void run() {
                    File next = new File(getFilesDir(), "web_new");
                    try {
                        clear(next);
                        next.mkdirs();
                        String fresh = "?t=" + System.currentTimeMillis();
                        String SOURCE = SOURCES[0];
                        try {
                            download(SOURCE + "version.txt" + fresh, new File(next, "version.txt"));
                        } catch (IOException missing) {
                            SOURCE = SOURCES[1];
                            download(SOURCE + "version.txt" + fresh, new File(next, "version.txt"));
                        }
                        if (version(next) <= Math.max(WEB, version(dir()))) {
                            clear(next);
                            say("You have the latest version.");
                            return;
                        }
                        download(SOURCE + "index.html" + fresh, new File(next, "index.html"));
                        download(SOURCE + "app.js" + fresh, new File(next, "app.js"));
                        clear(dir());
                        if (!next.renameTo(dir())) throw new IOException("shranjevanje");
                        touch("pending");
                        say("");
                    } catch (Exception e) {
                        clear(next);
                        say("Update failed. Check your internet.");
                    }
                }
            }.start();
        }
        @JavascriptInterface public boolean begin() {
            try {
                abort();
                out = new RandomAccessFile(temp, "rw");
                return true;
            } catch (IOException e) { return false; }
        }
        @JavascriptInterface public boolean write(double position, String data) {
            try {
                out.seek((long) position);
                out.write(Base64.decode(data, Base64.DEFAULT));
                return true;
            } catch (Exception e) { return false; }
        }
        @JavascriptInterface public void abort() {
            try { if (out != null) out.close(); } catch (IOException ignored) { }
            out = null;
            temp.delete();
        }
        @JavascriptInterface public String finish(String name) {
            Uri uri = null;
            try {
                out.close();
                out = null;
                ContentValues v = new ContentValues();
                v.put("_display_name", name);
                v.put("mime_type", "video/mp4");
                v.put("relative_path", "Movies/KillReel");
                uri = getContentResolver().insert(Uri.parse("content://media/external/video/media"), v);
                InputStream in = new FileInputStream(temp);
                OutputStream os = getContentResolver().openOutputStream(uri);
                byte[] buf = new byte[1 << 20];
                int n;
                while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                in.close();
                os.close();
                temp.delete();
                return "";
            } catch (Exception e) {
                if (uri != null) getContentResolver().delete(uri, null, null);
                return "Saving failed: " + e.getMessage();
            }
        }
        @JavascriptInterface public void busy(final boolean on) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }
    }
}

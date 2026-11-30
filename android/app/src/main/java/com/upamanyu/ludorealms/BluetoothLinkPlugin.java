package com.upamanyu.ludorealms;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothServerSocket;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * A two-phone link over Bluetooth Classic (RFCOMM serial).
 *
 * One phone hosts: it opens a server socket and becomes discoverable.
 * The other joins: it picks the host from paired or nearby devices.
 * After that both sides exchange newline-terminated UTF-8 text lines.
 *
 * Events sent to the web layer:
 *   connected    { name, address }
 *   message      { data }            one event per received line
 *   disconnected { reason }
 *   deviceFound  { name, address }   during a scan
 *   scanFinished {}
 */
@CapacitorPlugin(
    name = "BluetoothLink",
    permissions = {
        @Permission(
            alias = "nearby",
            strings = {
                "android.permission.BLUETOOTH_SCAN",
                "android.permission.BLUETOOTH_CONNECT",
                "android.permission.BLUETOOTH_ADVERTISE"
            }
        ),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
    }
)
@SuppressLint("MissingPermission")
public class BluetoothLinkPlugin extends Plugin {

    private static final UUID SERVICE_UUID = UUID.fromString("7b0a3c1e-5d2f-4c8a-9e41-6f1d2c3b4a5e");
    private static final String SERVICE_NAME = "LudoRealms";
    private static final int DISCOVERABLE_SECONDS = 120;

    private BluetoothAdapter adapter;
    private BluetoothServerSocket serverSocket;
    private BluetoothSocket socket;
    private OutputStream out;
    private BroadcastReceiver scanReceiver;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private volatile boolean closing = false;

    @Override
    public void load() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        adapter = manager != null ? manager.getAdapter() : null;
    }

    // ------------------------------------------------------- permissions ---

    private boolean modern() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
    }

    private String[] neededPermissions() {
        if (modern()) {
            return new String[] {
                "android.permission.BLUETOOTH_SCAN",
                "android.permission.BLUETOOTH_CONNECT",
                "android.permission.BLUETOOTH_ADVERTISE"
            };
        }
        return new String[] { Manifest.permission.ACCESS_FINE_LOCATION };
    }

    private boolean hasPermissions() {
        for (String p : neededPermissions()) {
            if (ContextCompat.checkSelfPermission(getContext(), p) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    private void resolveReady(PluginCall call, boolean ready, String reason) {
        JSObject res = new JSObject();
        res.put("ready", ready);
        if (!ready && reason != null) res.put("reason", reason);
        call.resolve(res);
    }

    /** Ask for the permissions Bluetooth needs and for Bluetooth to be switched on. */
    @PluginMethod
    public void ensureReady(PluginCall call) {
        if (adapter == null) {
            resolveReady(call, false, "This device has no Bluetooth.");
            return;
        }
        if (!hasPermissions()) {
            requestPermissionForAlias(modern() ? "nearby" : "location", call, "permissionDone");
            return;
        }
        enableOrResolve(call);
    }

    @PermissionCallback
    private void permissionDone(PluginCall call) {
        if (call == null) return;
        if (!hasPermissions()) {
            resolveReady(
                call,
                false,
                modern()
                    ? "Allow the Nearby devices permission to play over Bluetooth."
                    : "Allow the Location permission so nearby phones can be found."
            );
            return;
        }
        enableOrResolve(call);
    }

    private void enableOrResolve(PluginCall call) {
        if (adapter.isEnabled()) {
            resolveReady(call, true, null);
            return;
        }
        startActivityForResult(call, new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE), "enableDone");
    }

    @ActivityCallback
    private void enableDone(PluginCall call, ActivityResult result) {
        if (call == null) return;
        resolveReady(call, adapter != null && adapter.isEnabled(), "Turn Bluetooth on to play.");
    }

    private boolean usable(PluginCall call) {
        if (adapter == null || !adapter.isEnabled() || !hasPermissions()) {
            call.reject("Bluetooth is not ready.");
            return false;
        }
        return true;
    }

    // -------------------------------------------------------------- host ---

    /** Open a game for one friend to join and make this phone visible. */
    @PluginMethod
    public void host(PluginCall call) {
        if (!usable(call)) return;
        closeLink();
        closing = false;
        final BluetoothServerSocket server;
        try {
            server = adapter.listenUsingInsecureRfcommWithServiceRecord(SERVICE_NAME, SERVICE_UUID);
        } catch (IOException | SecurityException e) {
            call.reject("Could not open a Bluetooth game. " + e.getMessage());
            return;
        }
        serverSocket = server;
        Thread accept = new Thread(
            () -> {
                try {
                    BluetoothSocket s = server.accept();
                    try {
                        server.close();
                    } catch (IOException ignored) {}
                    if (serverSocket == server) serverSocket = null;
                    onConnected(s);
                } catch (IOException | SecurityException e) {
                    // accept() throws when the server socket is closed; that is a normal cancel
                }
            },
            "ludo-bt-accept"
        );
        accept.setDaemon(true);
        accept.start();

        Intent visible = new Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE);
        visible.putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, DISCOVERABLE_SECONDS);
        try {
            startActivityForResult(call, visible, "discoverableDone");
        } catch (RuntimeException e) {
            // Hosting still works for phones that are already paired.
            call.resolve();
        }
    }

    @ActivityCallback
    private void discoverableDone(PluginCall call, ActivityResult result) {
        if (call != null) call.resolve();
    }

    // -------------------------------------------------------------- join ---

    private JSObject describe(BluetoothDevice device) {
        JSObject o = new JSObject();
        String name = null;
        try {
            name = device.getName();
        } catch (SecurityException ignored) {}
        o.put("name", name != null ? name : "");
        o.put("address", device.getAddress());
        return o;
    }

    /** Phones this one has been paired with before. */
    @PluginMethod
    public void listDevices(PluginCall call) {
        if (!usable(call)) return;
        JSArray list = new JSArray();
        try {
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            if (bonded != null) for (BluetoothDevice d : bonded) list.put(describe(d));
        } catch (SecurityException ignored) {}
        JSObject res = new JSObject();
        res.put("devices", list);
        call.resolve(res);
    }

    /** Look for nearby phones. Results arrive as deviceFound events. */
    @PluginMethod
    public void startScan(PluginCall call) {
        if (!usable(call)) return;
        stopScan();
        scanReceiver =
            new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    String action = intent.getAction();
                    if (BluetoothDevice.ACTION_FOUND.equals(action)) {
                        BluetoothDevice device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                        if (device == null) return;
                        JSObject found = describe(device);
                        if (found.getString("name", "").isEmpty()) return;
                        notifyListeners("deviceFound", found);
                    } else if (BluetoothAdapter.ACTION_DISCOVERY_FINISHED.equals(action)) {
                        notifyListeners("scanFinished", new JSObject());
                    }
                }
            };
        IntentFilter filter = new IntentFilter();
        filter.addAction(BluetoothDevice.ACTION_FOUND);
        filter.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
        ContextCompat.registerReceiver(getContext(), scanReceiver, filter, ContextCompat.RECEIVER_EXPORTED);
        try {
            adapter.cancelDiscovery();
            adapter.startDiscovery();
        } catch (SecurityException e) {
            call.reject("Scanning is not allowed. " + e.getMessage());
            return;
        }
        call.resolve();
    }

    private void stopScan() {
        try {
            if (adapter != null) adapter.cancelDiscovery();
        } catch (SecurityException ignored) {}
        if (scanReceiver != null) {
            try {
                getContext().unregisterReceiver(scanReceiver);
            } catch (IllegalArgumentException ignored) {}
            scanReceiver = null;
        }
    }

    /** Join the game hosted by the phone with this address. */
    @PluginMethod
    public void connect(PluginCall call) {
        if (!usable(call)) return;
        final String address = call.getString("address");
        if (address == null || !BluetoothAdapter.checkBluetoothAddress(address)) {
            call.reject("That is not a Bluetooth address.");
            return;
        }
        stopScan();
        closeLink();
        closing = false;
        Thread connect = new Thread(
            () -> {
                BluetoothSocket s = null;
                try {
                    BluetoothDevice device = adapter.getRemoteDevice(address);
                    s = device.createInsecureRfcommSocketToServiceRecord(SERVICE_UUID);
                    s.connect();
                    onConnected(s);
                    call.resolve();
                } catch (IOException | SecurityException e) {
                    if (s != null) {
                        try {
                            s.close();
                        } catch (IOException ignored) {}
                    }
                    call.reject("Could not connect. Check that your friend chose Host a game and is close by.");
                }
            },
            "ludo-bt-connect"
        );
        connect.setDaemon(true);
        connect.start();
    }

    // -------------------------------------------------------------- link ---

    private void onConnected(BluetoothSocket s) throws IOException {
        synchronized (this) {
            socket = s;
            out = s.getOutputStream();
        }
        notifyListeners("connected", describe(s.getRemoteDevice()));
        Thread reader = new Thread(
            () -> {
                try {
                    BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
                    String line;
                    while ((line = in.readLine()) != null) {
                        if (line.isEmpty()) continue;
                        JSObject msg = new JSObject();
                        msg.put("data", line);
                        notifyListeners("message", msg);
                    }
                } catch (IOException ignored) {
                    // falls through to the disconnect notice
                }
                boolean wasOurs;
                synchronized (this) {
                    wasOurs = socket == s;
                }
                if (wasOurs && !closing) {
                    JSObject info = new JSObject();
                    info.put("reason", "The Bluetooth connection was lost.");
                    notifyListeners("disconnected", info);
                }
                if (wasOurs) closeLink();
            },
            "ludo-bt-read"
        );
        reader.setDaemon(true);
        reader.start();
    }

    /** Send one line of text to the other phone. */
    @PluginMethod
    public void send(PluginCall call) {
        final String data = call.getString("data");
        if (data == null) {
            call.reject("Nothing to send.");
            return;
        }
        writer.execute(
            () -> {
                OutputStream stream;
                synchronized (this) {
                    stream = out;
                }
                if (stream == null) {
                    call.reject("Not connected.");
                    return;
                }
                try {
                    stream.write((data.replace("\n", " ") + "\n").getBytes(StandardCharsets.UTF_8));
                    stream.flush();
                    call.resolve();
                } catch (IOException e) {
                    call.reject("Could not send. " + e.getMessage());
                }
            }
        );
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        closing = true;
        stopScan();
        closeLink();
        call.resolve();
    }

    private synchronized void closeLink() {
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {}
            serverSocket = null;
        }
        if (socket != null) {
            try {
                socket.close();
            } catch (IOException ignored) {}
            socket = null;
        }
        out = null;
    }

    @Override
    protected void handleOnDestroy() {
        closing = true;
        stopScan();
        closeLink();
        writer.shutdownNow();
    }
}

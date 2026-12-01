package com.upamanyu.ludorealms;

import android.app.Activity;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.AuthenticationResult;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;
import com.google.android.gms.games.SnapshotsClient;
import com.google.android.gms.games.snapshot.Snapshot;
import com.google.android.gms.games.snapshot.SnapshotMetadataChange;
import com.google.android.gms.tasks.Task;
import java.nio.charset.StandardCharsets;

/**
 * Google Play Games Services: sign-in, achievements, leaderboards and one cloud save.
 *
 * Nothing here runs until the game has a Play Games app id. It comes from
 * res/values/games_ids.xml, which holds "unset" until play/GAMES.md has been followed;
 * while it is unset every method answers { configured: false } and the web layer
 * hides the Play Games row of the settings.
 *
 * Achievements and leaderboards are asked for by a short key (first_victory,
 * total_wins ...); the ids of the console are the strings achievement_<key> and
 * leaderboard_<key> of games_ids.xml.
 *
 * Methods (all resolve; none rejects for a missing id, so the game never waits on them)
 *   status()                    { configured, signedIn, name }
 *   signIn()                    the same, after asking the player
 *   unlock({key}) progress({key, steps}) setSteps({key, steps}) score({key, score})
 *   showAchievements() showLeaderboards()
 *   loadSave()                  { data: "<json>" }  ("" when there is no save)
 *   storeSave({data})
 * Event: auth { configured, signedIn, name }
 */
@CapacitorPlugin(name = "PlayGames")
public class PlayGamesPlugin extends Plugin {

    private static final int REQUEST_UI = 9001;
    private static final String SAVE_NAME = "ludo-realms-progress";

    private boolean configured;

    @Override
    public void load() {
        configured = usable(string("app_id"));
        if (!configured) return;
        try {
            // starts the automatic sign-in of the Play Games app
            PlayGamesSdk.initialize(getContext().getApplicationContext());
        } catch (Throwable t) {
            configured = false;
        }
    }

    // ------------------------------------------------------------ helpers ---

    private String string(String name) {
        int id = getContext().getResources().getIdentifier(name, "string", getContext().getPackageName());
        return id == 0 ? null : getContext().getString(id);
    }

    private static boolean usable(String v) {
        return v != null && !v.trim().isEmpty() && !v.equalsIgnoreCase("unset") && !v.equals("0");
    }

    /** The console id of an achievement or leaderboard, or null when it has not been set. */
    private String id(String kind, String key) {
        if (key == null) return null;
        String v = string(kind + "_" + key);
        return usable(v) ? v : null;
    }

    private JSObject state(boolean signedIn, String name) {
        JSObject o = new JSObject();
        o.put("configured", configured);
        o.put("signedIn", signedIn);
        o.put("name", name == null ? "" : name);
        return o;
    }

    private void answer(PluginCall call, boolean signedIn) {
        Activity a = getActivity();
        if (!signedIn || a == null) {
            JSObject o = state(false, "");
            notifyListeners("auth", o);
            call.resolve(o);
            return;
        }
        PlayGames.getPlayersClient(a).getCurrentPlayer().addOnCompleteListener(t -> {
            String name = t.isSuccessful() && t.getResult() != null ? t.getResult().getDisplayName() : "";
            JSObject o = state(true, name);
            notifyListeners("auth", o);
            call.resolve(o);
        });
    }

    private void check(PluginCall call, Task<AuthenticationResult> task) {
        task.addOnCompleteListener(t -> answer(call, t.isSuccessful() && t.getResult() != null && t.getResult().isAuthenticated()));
    }

    // ------------------------------------------------------------ sign-in ---

    @PluginMethod
    public void status(PluginCall call) {
        Activity a = getActivity();
        if (!configured || a == null) {
            call.resolve(state(false, ""));
            return;
        }
        check(call, PlayGames.getGamesSignInClient(a).isAuthenticated());
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Activity a = getActivity();
        if (!configured || a == null) {
            call.resolve(state(false, ""));
            return;
        }
        check(call, PlayGames.getGamesSignInClient(a).signIn());
    }

    // ------------------------------------------------------- achievements ---

    @PluginMethod
    public void unlock(PluginCall call) {
        String id = id("achievement", call.getString("key"));
        Activity a = getActivity();
        if (configured && id != null && a != null) PlayGames.getAchievementsClient(a).unlock(id);
        call.resolve();
    }

    @PluginMethod
    public void progress(PluginCall call) {
        String id = id("achievement", call.getString("key"));
        Activity a = getActivity();
        int steps = call.getInt("steps", 1);
        if (configured && id != null && a != null && steps > 0) PlayGames.getAchievementsClient(a).increment(id, steps);
        call.resolve();
    }

    @PluginMethod
    public void setSteps(PluginCall call) {
        String id = id("achievement", call.getString("key"));
        Activity a = getActivity();
        int steps = call.getInt("steps", 0);
        if (configured && id != null && a != null && steps > 0) PlayGames.getAchievementsClient(a).setSteps(id, steps);
        call.resolve();
    }

    @PluginMethod
    public void showAchievements(PluginCall call) {
        Activity a = getActivity();
        if (!configured || a == null) {
            call.resolve();
            return;
        }
        PlayGames.getAchievementsClient(a).getAchievementsIntent().addOnSuccessListener(i -> {
            a.startActivityForResult(i, REQUEST_UI);
            call.resolve();
        }).addOnFailureListener(e -> call.resolve());
    }

    // -------------------------------------------------------- leaderboards ---

    @PluginMethod
    public void score(PluginCall call) {
        String id = id("leaderboard", call.getString("key"));
        Activity a = getActivity();
        Double score = call.getDouble("score");
        if (configured && id != null && a != null && score != null) PlayGames.getLeaderboardsClient(a).submitScore(id, Math.round(score));
        call.resolve();
    }

    @PluginMethod
    public void showLeaderboards(PluginCall call) {
        Activity a = getActivity();
        if (!configured || a == null) {
            call.resolve();
            return;
        }
        PlayGames.getLeaderboardsClient(a).getAllLeaderboardsIntent().addOnSuccessListener(i -> {
            a.startActivityForResult(i, REQUEST_UI);
            call.resolve();
        }).addOnFailureListener(e -> call.resolve());
    }

    // ----------------------------------------------------------- cloud save ---

    /** A conflict (two phones saved at once) is settled in favour of the newer save; the web layer merges the numbers anyway. */
    private Snapshot settle(SnapshotsClient.DataOrConflict<Snapshot> r) {
        if (!r.isConflict()) return r.getData();
        SnapshotsClient.SnapshotConflict c = r.getConflict();
        Snapshot mine = c.getSnapshot();
        Snapshot theirs = c.getConflictingSnapshot();
        return theirs.getMetadata().getLastModifiedTimestamp() > mine.getMetadata().getLastModifiedTimestamp() ? theirs : mine;
    }

    @PluginMethod
    public void loadSave(PluginCall call) {
        Activity a = getActivity();
        JSObject empty = new JSObject();
        empty.put("data", "");
        if (!configured || a == null) {
            call.resolve(empty);
            return;
        }
        SnapshotsClient client = PlayGames.getSnapshotsClient(a);
        client.open(SAVE_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED).addOnCompleteListener(t -> {
            if (!t.isSuccessful() || t.getResult() == null) {
                call.resolve(empty);
                return;
            }
            try {
                Snapshot s = settle(t.getResult());
                byte[] bytes = s == null ? new byte[0] : s.getSnapshotContents().readFully();
                JSObject o = new JSObject();
                o.put("data", new String(bytes, StandardCharsets.UTF_8));
                if (s != null) client.discardAndClose(s);
                call.resolve(o);
            } catch (Throwable e) {
                call.resolve(empty);
            }
        });
    }

    @PluginMethod
    public void storeSave(PluginCall call) {
        Activity a = getActivity();
        String data = call.getString("data");
        if (!configured || a == null || data == null) {
            call.resolve();
            return;
        }
        SnapshotsClient client = PlayGames.getSnapshotsClient(a);
        client.open(SAVE_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED).addOnCompleteListener(t -> {
            if (!t.isSuccessful() || t.getResult() == null) {
                call.resolve();
                return;
            }
            try {
                Snapshot s = settle(t.getResult());
                if (s == null) {
                    call.resolve();
                    return;
                }
                s.getSnapshotContents().writeBytes(data.getBytes(StandardCharsets.UTF_8));
                SnapshotMetadataChange change = new SnapshotMetadataChange.Builder().setDescription("Ludo Realms progress").build();
                client.commitAndClose(s, change).addOnCompleteListener(done -> call.resolve());
            } catch (Throwable e) {
                call.resolve();
            }
        });
    }
}

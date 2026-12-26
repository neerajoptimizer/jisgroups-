package com.jisgroup.admin;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import com.google.androidbrowserhelper.trusted.DelegationService;

/** Shows the website's notifications on a high-importance channel, so a new lead pops up with sound. */
public class LeadAlertService extends DelegationService {
    @Override
    public boolean onNotifyNotificationWithChannel(String tag, int id, Notification notification, String channelName) {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (!manager.areNotificationsEnabled()) return false;
        NotificationChannel channel = new NotificationChannel("leads", "New leads", NotificationManager.IMPORTANCE_HIGH);
        channel.enableVibration(true);
        manager.createNotificationChannel(channel);
        if (manager.getNotificationChannel("leads").getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        manager.notify(tag, id, Notification.Builder.recoverBuilder(this, notification).setChannelId("leads").build());
        return true;
    }
}

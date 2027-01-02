// What has to be in place before the first screen: the phone's own storage, its random numbers, and what a tapped
// reminder does. app/_layout.tsx loads this before anything else.
import "./polyfills";
import "./device";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { doseTarget, setTarget } from "./target";

SplashScreen.preventAutoHideAsync().catch(() => {});

// A reminder that comes while the app is open shows the same way.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

function tapped(r: Notifications.NotificationResponse | null) {
  const t = r && doseTarget(r.notification.request.content.data);
  if (t) setTarget(t);
}
Notifications.addNotificationResponseReceivedListener((r) => { tapped(r); Notifications.clearLastNotificationResponse(); });
// The one that opened the app, when it was closed.
tapped(Notifications.getLastNotificationResponse());
Notifications.clearLastNotificationResponse();

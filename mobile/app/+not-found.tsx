import { Redirect } from "expo-router";

/** A link to a screen the app doesn't have opens the home. */
export default function NotFound() {
  return <Redirect href="/" />;
}

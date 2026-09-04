import * as ScreenCapture from 'expo-screen-capture';

/**
 * Guards against expo-screen-capture's known native re-entrancy bug
 * (expo/expo#48985): calling preventScreenCaptureAsync() while protection is
 * already active (e.g. a focus/blur race during a back-navigation transition)
 * can nest secure canvases on iOS and permanently wedge the app to a black
 * screen until it's killed and restarted. No patched release exists yet for
 * our Expo SDK, so we track protection state in JS and only call the native
 * prevent/allow functions on an actual state transition, never redundantly.
 */
let protected_ = false;

export async function protectScreen() {
  if (protected_) return;
  protected_ = true;
  try {
    await ScreenCapture.preventScreenCaptureAsync();
  } catch {
    protected_ = false;
  }
}

export async function unprotectScreen() {
  if (!protected_) return;
  protected_ = false;
  try {
    await ScreenCapture.allowScreenCaptureAsync();
  } catch {}
}

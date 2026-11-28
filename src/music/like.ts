// The Dock music pop-out's + / like button (Spotify only). Pure: tested in src/__tests__/like.test.ts.

export interface LikeState {
  /** The playing track's Spotify uri (from the Web API), null until known or for ads. */
  uri: string | null;
  liked: boolean;
  /** A save or remove is on its way. */
  busy: boolean;
}

export interface LikeButton {
  show: boolean;
  disabled: boolean;
  label: string;
}

/**
 * Shown only when Spotify is the player. Not connected: the button stays clickable and points to
 * Settings › Music › Connect Spotify (liking needs Spotify's Web API). Connected: it works once
 * the playing track is known, and its label says what a click will do.
 */
export function likeButtonState(s: LikeState & { fromSpotify: boolean; connected: boolean | null }): LikeButton {
  if (!s.fromSpotify) return { show: false, disabled: true, label: "" };
  if (s.connected === false) return { show: true, disabled: false, label: "Like songs: connect Spotify in Settings" };
  if (!s.uri || s.connected === null) return { show: true, disabled: true, label: "Save to Liked Songs" };
  return { show: true, disabled: s.busy, label: s.liked ? "Remove from Liked Songs" : "Save to Liked Songs" };
}

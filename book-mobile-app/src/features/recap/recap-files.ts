// Slide images on the phone: a temporary folder while the viewer is open, plus the
// gallery and the share sheet. The native parts aren't in older builds and importing
// a package without its native code throws, so each one is loaded only when it's used.
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

const FOLDER = "year-in-books";

/** This build doesn't have the native code. The message is for the user. */
export class AppUpdateNeededError extends Error {
  constructor() {
    super("This needs a newer version of the Booklod app.");
    this.name = "AppUpdateNeededError";
  }
}

function requireNative(moduleName: string) {
  if (!requireOptionalNativeModule(moduleName)) throw new AppUpdateNeededError();
}

function fileSystem() {
  requireNative("FileSystem");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-file-system") as typeof import("expo-file-system");
}

function deleteFolder(...path: string[]) {
  try {
    const { Directory, Paths } = fileSystem();
    const folder = new Directory(Paths.cache, FOLDER, ...path);
    if (folder.exists) folder.delete();
  } catch {
    // Nothing to delete, or the system is already clearing the cache.
  }
}

export interface SlideFolder {
  /** Writes one image and returns its file:// address. */
  save: (name: string, bytes: Uint8Array) => Promise<string>;
  remove: () => void;
}

/** A folder for one visit. Also clears what's left if the app was killed during an earlier one. */
export function openSlideFolder(): SlideFolder {
  deleteFolder();
  const visit = String(Date.now());
  let removed = false;
  return {
    async save(name, bytes) {
      const { Directory, File, Paths } = fileSystem();
      const folder = new Directory(Paths.cache, FOLDER, visit);
      folder.create({ intermediates: true, idempotent: true });
      const file = new File(folder, name);
      await file.write(bytes);
      // The viewer closed while this was being written.
      if (removed) deleteFolder(visit);
      return file.uri;
    },
    remove() {
      removed = true;
      deleteFolder(visit);
    },
  };
}

/** Android 11+ lets an app add its own images without any permission. */
const needsPermission = () => Platform.OS !== "android" || Number(Platform.Version) < 30;

/** Adds images to the phone's gallery. Never asks to see the user's photos. */
export async function saveToGallery(uris: string[]): Promise<"saved" | "denied"> {
  requireNative("ExpoMediaLibraryNext");
  const { Asset, requestPermissionsAsync } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("expo-media-library") as typeof import("expo-media-library");
  if (needsPermission()) {
    const writeOnly = true;
    const { granted } = await requestPermissionsAsync(writeOnly);
    if (!granted) return "denied";
  }
  // One by one, so they end up in the gallery in order.
  for (const uri of uris) await Asset.create(uri);
  return "saved";
}

/** Opens the share sheet. It takes one file at a time, and doesn't say whether it was cancelled. */
export async function shareImage(uri: string): Promise<void> {
  requireNative("ExpoSharing");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { shareAsync } = require("expo-sharing") as typeof import("expo-sharing");
  await shareAsync(uri, { dialogTitle: "Share your Year in Books" });
}

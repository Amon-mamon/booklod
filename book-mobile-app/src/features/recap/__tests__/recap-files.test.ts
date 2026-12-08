const mockPlatform: { OS: string; Version: number | string } = { OS: "android", Version: 34 };
const mockNativeModule = jest.fn();
const mockLoaded = jest.fn();
const mockRequestPermissions = jest.fn();
const mockCreate = jest.fn();
const mockShare = jest.fn();
const mockWrite = jest.fn();
/** Paths of the folders and files that exist. */
const mockDisk = new Set<string>();

jest.mock("react-native", () => ({ Platform: mockPlatform }));
jest.mock("expo", () => ({ requireOptionalNativeModule: mockNativeModule }));
jest.mock("expo-media-library", () => {
  mockLoaded("media-library");
  return { requestPermissionsAsync: mockRequestPermissions, Asset: { create: mockCreate } };
});
jest.mock("expo-sharing", () => {
  mockLoaded("sharing");
  return { shareAsync: mockShare };
});
jest.mock("expo-file-system", () => {
  mockLoaded("file-system");
  class Entry {
    uri: string;
    constructor(...parts: (string | Entry)[]) {
      this.uri = parts.map((part) => (typeof part === "string" ? part : part.uri)).join("/");
    }
    get exists() {
      return [...mockDisk].some((path) => path === this.uri || path.startsWith(`${this.uri}/`));
    }
    create() {
      mockDisk.add(this.uri);
    }
    async write(bytes: Uint8Array) {
      await mockWrite(bytes);
      mockDisk.add(this.uri);
    }
    delete() {
      for (const path of [...mockDisk]) if (path === this.uri || path.startsWith(`${this.uri}/`)) mockDisk.delete(path);
    }
  }
  return { Directory: Entry, File: Entry, Paths: { cache: "file:///cache" } };
});

function load() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("../recap-files") as typeof import("../recap-files");
}

beforeEach(() => {
  jest.resetModules();
  jest.resetAllMocks();
  mockDisk.clear();
  mockNativeModule.mockReturnValue({});
  mockPlatform.OS = "android";
  mockPlatform.Version = 34;
});

describe("saveToGallery", () => {
  it("asks for nothing on Android 11 and newer", async () => {
    mockPlatform.Version = 30;
    await expect(load().saveToGallery(["file:///1.png", "file:///2.png"])).resolves.toBe("saved");
    expect(mockRequestPermissions).not.toHaveBeenCalled();
    expect(mockCreate.mock.calls).toEqual([["file:///1.png"], ["file:///2.png"]]);
  });

  it.each([
    ["Android 10", "android", 29],
    ["iOS", "ios", "18.0"],
  ])("asks only to add images on %s", async (_name, os, version) => {
    mockPlatform.OS = os;
    mockPlatform.Version = version;
    mockRequestPermissions.mockResolvedValueOnce({ granted: true }).mockResolvedValueOnce({ granted: false });
    const { saveToGallery } = load();
    await expect(saveToGallery(["file:///1.png"])).resolves.toBe("saved");
    await expect(saveToGallery(["file:///2.png"])).resolves.toBe("denied");
    expect(mockRequestPermissions).toHaveBeenCalledWith(true);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});

describe("builds without the native modules", () => {
  it("loads no package and explains what's wrong", async () => {
    mockNativeModule.mockReturnValue(null);
    const files = load();
    const folder = files.openSlideFolder();
    folder.remove();
    await expect(folder.save("1.png", new Uint8Array())).rejects.toThrow("newer version");
    await expect(files.saveToGallery(["file:///1.png"])).rejects.toThrow("newer version");
    await expect(files.shareImage("file:///1.png")).rejects.toThrow("newer version");
    expect(mockLoaded).not.toHaveBeenCalled();
  });
});

describe("openSlideFolder", () => {
  it("clears an earlier visit, and its own images when it closes", async () => {
    mockDisk.add("file:///cache/year-in-books/old/1.png");
    mockDisk.add("file:///cache/other.png");
    const folder = load().openSlideFolder();
    expect([...mockDisk]).toEqual(["file:///cache/other.png"]);

    const uri = await folder.save("1.png", new Uint8Array([1]));
    expect(uri).toMatch(/^file:\/\/\/cache\/year-in-books\/\d+\/1\.png$/);
    expect(mockDisk.has(uri)).toBe(true);
    folder.remove();
    expect([...mockDisk]).toEqual(["file:///cache/other.png"]);
  });

  it("leaves nothing behind when it closes during a save", async () => {
    let finishWrite = () => {};
    mockWrite.mockReturnValue(new Promise<void>((resolve) => (finishWrite = resolve)));
    const folder = load().openSlideFolder();
    const saving = folder.save("1.png", new Uint8Array([1]));
    folder.remove();
    finishWrite();
    await saving;
    expect(mockDisk.size).toBe(0);
  });
});

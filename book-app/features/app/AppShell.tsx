"use client";
// Signed-in app: loads the user's data once, guards every /app/* page, and
// renders the shared header, banners and tab bar around the current page.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Plus, BarChart2, Bell, Library as LibraryIcon, Loader2, MessagesSquare, User as UserIcon } from "lucide-react";
import { C } from "../../app/components/theme";
import { ConfirmModal } from "../../app/components/ui/ConfirmModal";
import { LogoMark } from "../../app/components/ui/LogoMark";
import { Toast } from "../../app/components/ui/Toast";
import { createBook, loadBooks, removeBook, updateBook } from "../library/data/library-repository";
import {
  deleteAccount,
  loadMe,
  loadSettings,
  updateMyProfile,
  type AppSettings,
  type ProfilePatch,
} from "../profile/data/profile-repository";
import { describeAuthError } from "../auth/auth-errors";
import { useAuth } from "../auth/useAuth";
import { planLimitCode } from "../shared/api-client";
import { atBookLimit } from "../shared/plan";
import { UpgradePromptModal, type UpgradePrompt } from "../shared/components/PlanNotices";
import { ChooseNameStep } from "../profile/components/ChooseNameStep";
import { hasUnseenAnnouncement, readSeenAnnouncement, writeSeenAnnouncement } from "../notifications/announcement";
import { getErrorMessage, type BooklodProfile, type BookRecord, type ToastMessage } from "../shared/types";

interface AppData {
  userId: string;
  books: BookRecord[];
  profile: BooklodProfile;
  isAdmin: boolean;
  settings: AppSettings | null;
  showToast: (message: string, type?: ToastMessage["type"]) => void;
  saveBook: (book: BookRecord) => Promise<void>;
  requestDeleteBook: (id: string) => void;
  /** Opens the add-book form, or the upgrade prompt when the plan doesn't allow another book. */
  requestAddBook: () => void;
  /** True when the library can take another book (not read-only, under the limit). */
  canAddBook: boolean;
  showUpgradePrompt: (prompt: UpgradePrompt) => void;
  updateProfile: (patch: ProfilePatch) => Promise<void>;
  /** Replaces the profile with one the API returned (e.g. after sharing changes). */
  setServerProfile: (profile: BooklodProfile) => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  /** Called by Notifications: hides the bell dot until the announcement text changes. */
  markAnnouncementSeen: (text: string) => void;
}

const AppContext = createContext<AppData | null>(null);

export function useApp(): AppData {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp must be used inside the /app layout.");
  return app;
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, authReady, authError, setAuthError, signOut } = useAuth();
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<BooklodProfile | null>(null);
  // Latest profile for callbacks, so quick successive edits don't build on stale state.
  const profileRef = useRef<BooklodProfile | null>(null);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<UpgradePrompt | null>(null);
  // Last announcement opened in Notifications (localStorage); null on the server.
  // The bell only renders after the user data loads, so this never differs between server and client markup.
  const [seenAnnouncement, setSeenAnnouncement] = useState<string | null>(() =>
    typeof window === "undefined" ? null : readSeenAnnouncement(),
  );
  // Set after the name step is done, or after a failed skip so it doesn't block this visit.
  const [namePromptDismissed, setNamePromptDismissed] = useState(false);
  // Set while signing out / deleting, so the guard sends the user home instead of to /signin.
  const leaving = useRef(false);
  const loading = !authReady || Boolean(user && loadedUserId !== user.id);

  const showToast = useCallback((message: string, type: ToastMessage["type"] = "success") => {
    setToast({ message, type, id: Date.now() });
  }, []);

  // Public settings (announcement banner, support email). Optional.
  useEffect(() => {
    let active = true;
    loadSettings()
      .then((next) => active && setSettings(next))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const markAnnouncementSeen = useCallback((text: string) => {
    setSeenAnnouncement((current) => {
      if (current !== text) writeSeenAnnouncement(text);
      return text;
    });
  }, []);

  // Signed-out visitors never see the app.
  useEffect(() => {
    if (authReady && !user) router.replace(leaving.current ? "/" : "/signin");
  }, [authReady, user, router]);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;

    (async () => {
      // The API creates the default profile on first call and adds the plan fields.
      const [savedLibrary, me] = await Promise.all([loadBooks(user.id), loadMe()]);
      if (active) {
        setBooks(savedLibrary.books);
        setProfile(me.profile);
        setIsAdmin(me.isAdmin);
        setLoadedUserId(user.id);
        setAuthError("");
      }
    })().catch((error: unknown) => {
      if (active) {
        setAuthError(getErrorMessage(error, "Unable to load your Booklod data."));
        setBooks([]);
        setProfile(null);
        setLoadedUserId(user.id);
      }
    });

    return () => {
      active = false;
    };
  }, [authReady, user, setAuthError]);

  const resetData = useCallback(() => {
    setNamePromptDismissed(false);
    setProfile(null);
    setIsAdmin(false);
    setBooks([]);
    setLoadedUserId(null);
  }, []);

  const handleSignOut = useCallback(async () => {
    leaving.current = true;
    try {
      await signOut();
      resetData();
    } catch (error: unknown) {
      leaving.current = false;
      showToast(describeAuthError(error, "We couldn't sign you out. Please try again.").message, "error");
    }
  }, [signOut, resetData, showToast]);

  const handleDeleteAccount = useCallback(async () => {
    if (!user) throw new Error("You must be signed in to delete your Booklod account.");
    await deleteAccount();
    leaving.current = true;
    await signOut();
    resetData();
  }, [user, signOut, resetData]);

  const setServerProfile = useCallback((next: BooklodProfile) => {
    profileRef.current = next;
    setProfile(next);
  }, []);

  const updateProfile = useCallback(
    async (patch: ProfilePatch) => {
      if (!user || !profileRef.current) throw new Error("You must be signed in to update your profile.");
      setServerProfile(await updateMyProfile(patch));
    },
    [user, setServerProfile],
  );

  const continueWithName = useCallback(
    async (name: string) => {
      await updateProfile({ name });
      setNamePromptDismissed(true);
    },
    [updateProfile],
  );

  const skipNamePrompt = useCallback(async () => {
    await updateProfile({ namePromptDone: true });
    setNamePromptDismissed(true);
  }, [updateProfile]);

  // After the API refuses a write because of the plan, the local profile is
  // stale (e.g. access just ended): reload it so the UI shows the right state.
  const handlePlanError = useCallback(
    (error: unknown): boolean => {
      const code = planLimitCode(error);
      if (!code) return false;
      setUpgradePrompt({ code, message: getErrorMessage(error, ""), plan: profileRef.current?.plan });
      loadMe()
        .then((me) => setServerProfile(me.profile))
        .catch(() => undefined);
      return true;
    },
    [setServerProfile],
  );

  const canAddBook = Boolean(profile && !profile.readOnly && !atBookLimit(profile, books.length));

  const requestAddBook = useCallback(() => {
    const current = profileRef.current;
    if (current?.readOnly) {
      setUpgradePrompt({ code: "read_only", plan: current.plan });
    } else if (current && atBookLimit(current, books.length)) {
      setUpgradePrompt({
        code: "book_limit_reached",
        message: `You've reached your plan's limit of ${current.bookLimit} books.`,
        plan: current.plan,
      });
    } else {
      router.push("/app/library/new");
    }
  }, [books.length, router]);

  const requestDeleteBook = useCallback((id: string) => {
    const current = profileRef.current;
    if (current?.readOnly) setUpgradePrompt({ code: "read_only", plan: current.plan });
    else setPendingDeleteId(id);
  }, []);

  // The form stays open until the API accepts the book, so a rejected save loses nothing.
  const saveBook = useCallback(
    async (book: BookRecord) => {
      const exists = books.some((b) => b.id === book.id);
      try {
        const saved = exists ? await updateBook(book) : await createBook(book);
        setBooks((current) => (exists ? current.map((b) => (b.id === saved.id ? saved : b)) : [saved, ...current]));
        router.replace(`/app/library/${encodeURIComponent(saved.id)}`);
        showToast(exists ? "Book updated" : "Book added to your library");
      } catch (error: unknown) {
        if (!handlePlanError(error)) showToast(getErrorMessage(error, "Unable to save this book."), "error");
      }
    },
    [books, router, showToast, handlePlanError],
  );

  async function confirmDeleteBook() {
    if (!pendingDeleteId) return;
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    try {
      await removeBook(id);
      setBooks((current) => current.filter((b) => b.id !== id));
      router.replace("/app/library");
      showToast("Book deleted");
    } catch (error: unknown) {
      if (!handlePlanError(error)) showToast(getErrorMessage(error, "Unable to delete this book."), "error");
    }
  }

  if (loading || !user) {
    return (
      <div style={{ background: C.cream }} className="w-full min-h-full flex items-center justify-center py-24">
        <Loader2 className="animate-spin" style={{ color: C.green }} size={22} />
      </div>
    );
  }

  if (!profile) {
    return (
      <div style={{ background: C.cream, fontFamily: "'Poppins', sans-serif" }} className="w-full min-h-full px-4 py-24">
        <div className="max-w-sm mx-auto text-center">
          <p role="alert" className="text-sm rounded-lg px-3 py-2" style={{ background: "#FDECEC", color: "#B23A3A" }}>
            {authError || "Unable to load your Booklod data."}
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <button onClick={() => window.location.reload()} className="rounded-full px-5 py-2 text-sm font-semibold text-white" style={{ background: C.orange }}>
              Try again
            </button>
            <button onClick={handleSignOut} className="rounded-full px-5 py-2 text-sm font-semibold" style={{ color: C.navy }}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // One-time name step after sign-in, before the app (namePromptDone is server-owned).
  if (profile.namePromptDone === false && !namePromptDismissed) {
    return (
      <>
        <ChooseNameStep
          initialName={profile.name || ""}
          onContinue={continueWithName}
          onSkip={skipNamePrompt}
          onDismiss={() => setNamePromptDismissed(true)}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // The recap fills the whole screen and has its own close button.
  const fullScreen = pathname === "/app/digest/recap";
  // Top-level pages show the tab bar; detail pages, forms and Notifications have their own back buttons.
  const tab = pathname === "/app/digest"
    ? "digest"
    : pathname === "/app/afterword"
      ? "afterword"
      : pathname.startsWith("/app/profile")
        ? "profile"
        : pathname === "/app/library"
          ? "library"
          : null;
  // The dot clears once the current announcement has been opened in Notifications.
  const hasNews = seenAnnouncement !== null && hasUnseenAnnouncement(settings, seenAnnouncement);

  return (
    <AppContext.Provider
      value={{
        userId: user.id,
        books,
        profile,
        isAdmin,
        settings,
        showToast,
        saveBook,
        requestDeleteBook,
        requestAddBook,
        canAddBook,
        showUpgradePrompt: setUpgradePrompt,
        updateProfile,
        setServerProfile,
        signOut: handleSignOut,
        deleteAccount: handleDeleteAccount,
        markAnnouncementSeen,
      }}
    >
      <div style={{ background: C.cream, fontFamily: "'Poppins', sans-serif" }} className="w-full min-h-full px-4 pt-5">
        {!fullScreen && (
          <div className="max-w-xl mx-auto flex items-center justify-between mb-5">
            <button onClick={() => router.push("/app/library")} className="flex items-center gap-2.5">
              <LogoMark size={30} />
              <h1 className="text-lg font-bold leading-none" style={{ color: C.navy }}>
                Book<span style={{ color: C.green }}>l</span>
                <span style={{ color: C.orange }}>od</span>
              </h1>
            </button>
            <button
              onClick={() => router.push("/app/notifications")}
              aria-label={hasNews ? "Notifications, new update" : "Notifications"}
              aria-current={pathname.startsWith("/app/notifications") ? "page" : undefined}
              className="relative p-2 -mr-2 rounded-full hover:bg-black/5 transition"
              style={{ color: C.navy }}
            >
              <Bell size={22} />
              {hasNews && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full border" style={{ background: C.orange, borderColor: C.cream }} />
              )}
            </button>
          </div>
        )}

        {settings?.announcement_enabled && settings.announcement_text && (
          <div role="status" className="max-w-xl mx-auto mb-3 text-xs rounded-lg px-3 py-2" style={{ background: C.greenT, color: C.navy }}>
            {settings.announcement_text}
          </div>
        )}
        {authError && (
          <div role="alert" className="max-w-xl mx-auto mb-3 text-xs rounded-lg px-3 py-2" style={{ background: "#FDECEC", color: "#B23A3A" }}>
            {authError}
          </div>
        )}

        {children}

        {/* Tab bar on the top-level pages; book detail and forms have their own back buttons. */}
        {tab && (
          <nav aria-label="Main" className="fixed bottom-0 left-0 right-0 bg-white border-t flex justify-center gap-1 py-2" style={{ borderColor: C.tan }}>
            <div className="max-w-xl w-full flex items-center gap-2 px-4">
              <TabButton active={tab === "library"} icon={LibraryIcon} label="Library" onClick={() => router.push("/app/library")} />
              <TabButton active={tab === "afterword"} icon={MessagesSquare} label="Afterword" onClick={() => router.push("/app/afterword")} />
              <div className="flex-1 flex justify-center">
                {/* On Afterword, + writes a post; everywhere else it adds a book. */}
                <button
                  onClick={tab === "afterword" ? () => router.push("/app/afterword/new") : requestAddBook}
                  aria-label={
                    tab === "afterword" ? "Write a post" : profile.readOnly ? "Add book (your library is read-only)" : "Add book"
                  }
                  title={tab === "afterword" ? "Write a post" : profile.readOnly ? "Your library is read-only" : "Add book"}
                  className="-mt-8 w-14 h-14 rounded-full flex items-center justify-center text-white shadow-lg border-4 transition active:scale-95"
                  style={{ background: C.orange, borderColor: C.cream }}
                >
                  <Plus size={26} />
                </button>
              </div>
              <TabButton active={tab === "digest"} icon={BarChart2} label="Digest" onClick={() => router.push("/app/digest")} />
              <TabButton active={tab === "profile"} icon={UserIcon} label="Profile" onClick={() => router.push("/app/profile")} />
            </div>
          </nav>
        )}
        <div className="h-16" />

        {pendingDeleteId && (
          <ConfirmModal
            title="Delete this book?"
            body="Its reading history will be lost. This can't be undone."
            confirmLabel="Delete"
            danger
            onConfirm={confirmDeleteBook}
            onClose={() => setPendingDeleteId(null)}
          />
        )}
        {upgradePrompt && <UpgradePromptModal prompt={upgradePrompt} onClose={() => setUpgradePrompt(null)} />}
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </div>
    </AppContext.Provider>
  );
}

function TabButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: typeof LibraryIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className="flex-1 min-w-0 flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition"
      style={{ color: active ? C.orange : "#9A958D" }}
    >
      <Icon size={19} />
      <span className="text-[11px] font-medium">{label}</span>
    </button>
  );
}

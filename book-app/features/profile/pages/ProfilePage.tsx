"use client";
import { useState, useRef } from "react";
import { Loader2, Camera, LogOut, Sparkles, ChevronRight, HelpCircle, Shield, FileText, ShieldCheck, Flag } from "lucide-react";
import { C } from "../../../app/components/theme";
import { ConfirmModal } from "../../../app/components/ui/ConfirmModal";
import { Pill } from "../../../app/components/ui/Pill";
import { SectionHeading } from "../../../app/components/ui/SectionHeading";
import { useRouter } from "next/navigation";
import { DEFAULT_NOTIFICATIONS, compressImageFile } from "../../shared/shared";
import { publishMyShelf, unpublishMyShelf, type ProfilePatch } from "../data/profile-repository";
import { NavRow, ToggleRow } from "../components/ProfileControls";
import { NAME_MAX, nameHint, nameProblem } from "../name-rules";
import { HelpModal } from "../components/SupportModals";
import { ReportModal } from "../../reports/components/ReportModal";
import { EMPTY_REPORT } from "../../reports/report-rules";
import { DeleteAccountModal } from "../components/AccountModals";
import { PlanCard } from "../components/PlanCard";
import { ViewSharedShelfModal } from "../components/SharedShelfModal";
import { getErrorMessage, type BooklodProfile } from "../../shared/types";
import type { ToastMessage } from "../../shared/types";

interface ProfilePageProps {
  profile: BooklodProfile | null;
  bookCount: number;
  isAdmin?: boolean;
  supportEmail?: string;
  onSignOut: () => Promise<void>;
  onUpdateProfile: (patch: ProfilePatch) => Promise<void>;
  /** Takes a profile the API returned (sharing on/off). */
  onProfileChanged: (profile: BooklodProfile) => void;
  onDeleteAccount: () => Promise<void>;
  showToast: (message: string, type?: ToastMessage["type"]) => void;
}

export function ProfilePage({
  profile,
  bookCount,
  isAdmin = false,
  supportEmail = "",
  onSignOut,
  onUpdateProfile,
  onProfileChanged,
  onDeleteAccount,
  showToast,
}: ProfilePageProps) {
  const router = useRouter();
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(profile?.name || "");
  const [nameError, setNameError] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportDraft, setReportDraft] = useState(EMPTY_REPORT);
  const [showDelete, setShowDelete] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [showViewShared, setShowViewShared] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!profile) return null;
  const activeProfile: BooklodProfile = profile;
  const notif = activeProfile.notifications || DEFAULT_NOTIFICATIONS;
  const canShare = activeProfile.canShare === true;
  // Server error after a save, otherwise the live 2-40 / no "@" check.
  const shownNameError = nameError || nameProblem(nameDraft);

  async function handlePhotoFile(file: File | null | undefined) {
    if (!file) return;
    setPhotoError("");
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFile(file);
      await onUpdateProfile({ photoUrl: compressed });
      showToast("Profile photo updated");
    } catch (error: unknown) {
      setPhotoError(
        error instanceof Error && error.message === "unsupported-type"
          ? "That file type isn't supported — try a JPG, PNG, or WEBP image."
          : getErrorMessage(error, "Couldn't process that image — please try another file.")
      );
    }
    setUploadingPhoto(false);
  }

  function startEditingName() {
    setNameDraft(activeProfile.name || "");
    setNameError("");
    setEditingName(true);
  }

  function cancelEditingName() {
    setNameDraft(activeProfile.name || "");
    setNameError("");
    setEditingName(false);
  }

  // Same rule as the name step and the API: 2-40 characters, no "@".
  async function saveName() {
    if (savingName) return;
    const trimmed = nameDraft.trim();
    const problem = nameProblem(trimmed);
    if (problem) {
      setNameError(problem);
      return;
    }
    if (trimmed === activeProfile.name) {
      cancelEditingName();
      return;
    }
    setSavingName(true);
    setNameError("");
    try {
      await onUpdateProfile({ name: trimmed });
      setEditingName(false);
      showToast("Name updated");
    } catch (error: unknown) {
      setNameError(getErrorMessage(error, "Unable to update your profile."));
    } finally {
      setSavingName(false);
    }
  }

  async function toggleNotif(key: keyof BooklodProfile["notifications"]) {
    try {
      await onUpdateProfile({ notifications: { ...notif, [key]: !notif[key] } });
    } catch (error: unknown) {
      showToast(getErrorMessage(error, "Unable to update your notification settings."), "error");
    }
  }

  async function handleToggleShare() {
    setSharing(true);
    try {
      if (!activeProfile.shareEnabled) {
        onProfileChanged(await publishMyShelf());
        showToast("Shelf sharing turned on");
      } else {
        onProfileChanged(await unpublishMyShelf());
        showToast("Shelf sharing turned off");
      }
    } catch (error: unknown) {
      showToast(getErrorMessage(error, "Unable to update shelf sharing."), "error");
    } finally {
      setSharing(false);
    }
  }

  async function handleRefreshShare() {
    if (!activeProfile.shareCode) return;
    setSharing(true);
    try {
      onProfileChanged(await publishMyShelf());
      showToast("Shared shelf refreshed");
    } catch (error: unknown) {
      showToast(getErrorMessage(error, "Unable to refresh your shared shelf."), "error");
    } finally {
      setSharing(false);
    }
  }

  function copyCode() {
    if (!activeProfile.shareCode) return;
    if (navigator.clipboard) navigator.clipboard.writeText(activeProfile.shareCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="max-w-xl mx-auto pb-10">
      <h2 className="text-xl font-semibold mb-5" style={{ color: C.navy }}>
        Profile
      </h2>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files && e.target.files[0];
          handlePhotoFile(file);
          e.target.value = "";
        }}
      />

      {/* Summary card */}
      <div className="rounded-2xl bg-white p-5 flex items-center gap-4 mb-2" style={{ border: `1px solid ${C.tan}` }}>
        <button
          onClick={() => fileInputRef.current && fileInputRef.current.click()}
          disabled={uploadingPhoto}
          className="relative flex-shrink-0"
        >
          <div
            className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center text-xl font-semibold text-white"
            style={{ background: C.green }}
          >
            {uploadingPhoto ? (
              <Loader2 size={18} className="animate-spin" />
            ) : activeProfile.photoUrl ? (
              <img src={activeProfile.photoUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              activeProfile.avatarInitial
            )}
          </div>
          <span
            className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center"
            style={{ background: C.navy, border: "2px solid white" }}
          >
            <Camera size={11} color="white" />
          </span>
        </button>
        <div className="min-w-0">
          {activeProfile.name ? (
            <p className="font-semibold truncate" style={{ color: C.navy }}>{activeProfile.name}</p>
          ) : (
            <p className="font-medium truncate italic" style={{ color: C.muted }}>Add your name</p>
          )}
          <Pill color={C.navyT} textColor={C.navy} style={{ marginTop: 6 }}>
            Signed in with {activeProfile.provider}
          </Pill>
        </div>
      </div>
      {photoError && <p className="text-xs mb-3" style={{ color: "#B23A3A" }}>{photoError}</p>}

      <SectionHeading>Plan</SectionHeading>
      <PlanCard profile={activeProfile} bookCount={bookCount} />

      <SectionHeading>Share Your Shelf</SectionHeading>
      <div className="rounded-2xl bg-white overflow-hidden mb-5" style={{ border: `1px solid ${C.tan}` }}>
        <div className="px-4 py-3.5" style={{ borderBottom: `1px solid ${C.tan}` }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm flex items-center gap-1.5" style={{ color: C.navy }}>
                <Sparkles size={14} style={{ color: C.orange }} aria-hidden /> Share Your Shelf
              </p>
              <p className="text-xs mt-0.5" style={{ color: C.muted }}>
                {canShare
                  ? "Invite-only. Only people you give the code to can view it."
                  : "Sharing is off while your library is read-only. Get Booklod Premium in the Booklod app to share again."}
              </p>
            </div>
            {canShare && (
              <button
                onClick={handleToggleShare}
                disabled={sharing}
                role="switch"
                aria-checked={activeProfile.shareEnabled}
                aria-label="Share Your Shelf"
                className="relative flex-shrink-0 w-11 h-6 rounded-full transition disabled:opacity-60"
                style={{ background: activeProfile.shareEnabled ? C.green : C.tan }}
              >
                <span
                  className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform"
                  style={{ transform: activeProfile.shareEnabled ? "translateX(20px)" : "translateX(0)" }}
                />
              </button>
            )}
          </div>
          {canShare && activeProfile.shareEnabled && activeProfile.shareCode && (
            <div className="mt-3 rounded-xl px-3 py-2.5 flex items-center justify-between gap-3" style={{ background: C.cream }}>
              <span className="min-w-0 flex-1 break-all text-sm font-bold tracking-wider" style={{ color: C.navy }}>{activeProfile.shareCode}</span>
              <div className="flex items-center gap-3">
                <button onClick={handleRefreshShare} disabled={sharing} className="text-xs font-medium" style={{ color: C.green }}>
                  {sharing ? "…" : "Refresh"}
                </button>
                <button onClick={copyCode} className="text-xs font-medium" style={{ color: C.green }}>
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
            </div>
          )}
        </div>
        <button
          onClick={() => setShowViewShared(true)}
          className="w-full flex items-center justify-between px-4 py-3 text-left"
        >
          <span className="text-sm" style={{ color: C.navy }}>View a Shared Shelf</span>
          <ChevronRight size={14} style={{ color: C.muted }} />
        </button>
      </div>

      <div className="mt-3">
        <SectionHeading>Profile</SectionHeading>
        <div className="rounded-2xl bg-white overflow-hidden mb-5" style={{ border: `1px solid ${C.tan}` }}>
          {editingName ? (
            <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.tan}` }}>
              <div className="flex items-center gap-2">
                <input
                  autoFocus
                  aria-label="Name"
                  aria-invalid={Boolean(shownNameError)}
                  aria-describedby="profile-name-hint"
                  value={nameDraft}
                  maxLength={NAME_MAX * 2 + 20}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    setNameError("");
                  }}
                  placeholder="Add your name"
                  className="flex-1 text-sm outline-none"
                  style={{ color: C.navy }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveName();
                    if (e.key === "Escape") cancelEditingName();
                  }}
                />
                {savingName ? (
                  <Loader2 size={14} className="animate-spin flex-shrink-0" style={{ color: C.green }} />
                ) : (
                  <button onClick={saveName} className="text-xs font-semibold flex-shrink-0" style={{ color: C.green }}>
                    Save
                  </button>
                )}
              </div>
              <p id="profile-name-hint" role={nameError ? "alert" : undefined} className="mt-1 text-xs" style={{ color: shownNameError ? "#B23A3A" : C.muted }}>
                {shownNameError ? `${shownNameError} ` : ""}
                {nameHint(nameDraft)}
              </p>
            </div>
          ) : (
            <button
              onClick={startEditingName}
              className="w-full flex items-center justify-between px-4 py-3 text-left"
              style={{ borderBottom: `1px solid ${C.tan}` }}
            >
              <span className="text-sm" style={{ color: C.navy }}>Name</span>
              <span className="text-sm flex items-center gap-1.5" style={{ color: C.muted }}>
                {activeProfile.name || "Add your name"} <ChevronRight size={14} />
              </span>
            </button>
          )}
          <button
            onClick={() => fileInputRef.current && fileInputRef.current.click()}
            className="w-full flex items-center justify-between px-4 py-3 text-left"
          >
            <span className="text-sm" style={{ color: C.navy }}>Profile Photo</span>
            <span className="flex items-center gap-2">
              <div
                className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center text-[10px] font-semibold text-white"
                style={{ background: C.green }}
              >
                {activeProfile.photoUrl ? (
                  <img src={activeProfile.photoUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  activeProfile.avatarInitial
                )}
              </div>
              <ChevronRight size={14} style={{ color: C.muted }} />
            </span>
          </button>
        </div>

        <SectionHeading>Notifications</SectionHeading>
        <div className="rounded-2xl bg-white overflow-hidden mb-5" style={{ border: `1px solid ${C.tan}` }}>
          <ToggleRow
            label="Reading Reminders"
            hint="Nudges about books you're currently reading"
            checked={notif.readingReminders}
            onChange={() => toggleNotif("readingReminders")}
          />
          <ToggleRow
            label="Book Updates"
            hint="Important updates about your library"
            checked={notif.bookUpdates}
            onChange={() => toggleNotif("bookUpdates")}
          />
          <ToggleRow
            label="Product Updates"
            hint="New features and announcements"
            checked={notif.productUpdates}
            onChange={() => toggleNotif("productUpdates")}
            last
          />
        </div>

        <SectionHeading>Feedback & Support</SectionHeading>
        <div className="rounded-2xl bg-white overflow-hidden mb-5" style={{ border: `1px solid ${C.tan}` }}>
          <NavRow icon={HelpCircle} label="Help & Support" onClick={() => setShowHelp(true)} />
          <NavRow icon={Flag} label="Report a problem or share an idea" onClick={() => setShowReport(true)} last />
        </div>

        <SectionHeading>About</SectionHeading>
        <div className="rounded-2xl bg-white overflow-hidden mb-5" style={{ border: `1px solid ${C.tan}` }}>
          <NavRow icon={Shield} label="Privacy Policy" onClick={() => router.push("/privacy")} />
          <NavRow icon={FileText} label="Terms & Conditions" onClick={() => router.push("/terms")} last />
        </div>

        {isAdmin && (
          <>
            <SectionHeading>Admin</SectionHeading>
            <div className="rounded-2xl bg-white overflow-hidden mb-5" style={{ border: `1px solid ${C.tan}` }}>
              <NavRow icon={ShieldCheck} label="Admin: users, plans, reports & settings" onClick={() => router.push("/app/admin")} last />
            </div>
          </>
        )}

        <SectionHeading>Account</SectionHeading>
        <div className="rounded-2xl bg-white overflow-hidden mb-5" style={{ border: `1px solid ${C.tan}` }}>
          <NavRow label="Delete Account" onClick={() => setShowDelete(true)} danger />
          <NavRow icon={LogOut} label="Sign Out" onClick={() => setShowSignOutConfirm(true)} last />
        </div>
      </div>

      {showHelp && (
        <HelpModal
          onClose={() => setShowHelp(false)}
          onReport={() => {
            setShowHelp(false);
            setShowReport(true);
          }}
          supportEmail={supportEmail}
        />
      )}
      {showReport && (
        <ReportModal draft={reportDraft} onDraftChange={setReportDraft} onClose={() => setShowReport(false)} />
      )}
      {showViewShared && <ViewSharedShelfModal onClose={() => setShowViewShared(false)} />}
      {showDelete && (
        <DeleteAccountModal
          onClose={() => setShowDelete(false)}
          onConfirm={onDeleteAccount}
        />
      )}
      {showSignOutConfirm && (
        <ConfirmModal
          title="Sign out of Booklod?"
          body="Your books and settings stay saved — you can sign back in anytime."
          confirmLabel="Sign Out"
          onConfirm={onSignOut}
          onClose={() => setShowSignOutConfirm(false)}
        />
      )}
    </div>
  );
}

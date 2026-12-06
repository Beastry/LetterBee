import { DISPLAY_NAME_MAX_LENGTH } from "@/lib/profile";
import { saveContactNoteAction } from "./actions";

export function ContactName({
  displayName,
  accountName,
}: {
  displayName: string;
  accountName: string;
}) {
  return (
    <>
      <p data-testid="contact-display-name">{displayName}</p>
      {displayName !== accountName ? (
        <p className="mt-1 text-sm text-[#6f5a43]" data-testid="contact-account-name">
          账号名：{accountName}
        </p>
      ) : null}
    </>
  );
}

/** Edit the signed-in viewer's note. Shown only while the relationship is CONNECTED. */
export function ContactNoteForm({
  contactId,
  accountName,
  note,
  next,
}: {
  contactId: string;
  accountName: string;
  note: string;
  next: string;
}) {
  return (
    <form action={saveContactNoteAction} className="mt-3 flex flex-wrap items-end gap-3">
      <label className="block text-sm text-[#5d4329]">
        本侧备注
        <input
          name="note"
          defaultValue={note}
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          placeholder="留空则显示对方账号名"
          aria-label={`对${accountName}的本侧备注`}
          autoComplete="off"
          className="mt-1 block w-56 rounded-xl border border-[#d7c3a4] bg-white/80 px-3 py-2"
          data-testid="contact-note-input"
        />
      </label>
      <input type="hidden" name="contactId" value={contactId} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" className="underline" data-testid="save-contact-note">
        保存备注
      </button>
    </form>
  );
}

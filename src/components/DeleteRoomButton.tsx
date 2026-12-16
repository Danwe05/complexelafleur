"use client";

import { deleteRoom } from "@/app/(admin)/admin/(panel)/actions";
import { SubmitButton } from "./SubmitButton";

export function DeleteRoomButton({ id, label, confirmText }: { id: string; label: string; confirmText: string }) {
  return (
    <form
      action={deleteRoom}
      onSubmit={(e) => {
        if (!window.confirm(confirmText)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="btn btn-danger btn-sm">{label}</SubmitButton>
    </form>
  );
}

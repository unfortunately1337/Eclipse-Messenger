import { ArrowLeft, X } from "lucide-react";

/** A plain matte while profile data loads, with navigation available from frame one. */
export function ProfilePendingControls({ own, label, closeLabel, onClose, inset = false }: {
  own?: boolean;
  label: string;
  closeLabel: string;
  onClose: () => void;
  inset?: boolean;
}) {
  const placement = own ? "justify-start" : "justify-end";
  return <header data-profile-header data-profile-pending-controls className={"flex shrink-0 " + placement + (inset ? " p-4" : "")}>
    <button type="button" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-black/8 dark:hover:bg-white/10"
      aria-label={closeLabel} onClick={onClose}>
      {own ? <ArrowLeft size={22} aria-hidden="true" /> : <X size={22} aria-hidden="true" />}
    </button>
    <span role="status" className="sr-only">{label}</span>
  </header>;
}

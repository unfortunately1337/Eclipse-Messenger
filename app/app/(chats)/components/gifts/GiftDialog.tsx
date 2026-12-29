"use client";

import { useRef, useState } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { showAppToast } from "@/lib/client/app-toast";
import { moonAmount } from "./moonAmount";
import { Dialog } from "radix-ui";
import { type GiftView } from "./GiftProvider";
import { SendGift } from "./SendGift";
import { GiftDetails, GiftCollection, GiftReceiptDetails, ReceivedGift } from "./GiftCollection";
import styles from "./GiftDialog.module.css";

export default function GiftDialog({ initial, onDismiss }: { initial: GiftView; onDismiss: () => void }) {
  const t = useTranslation();
  const credit = useRef<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(true);
  function onExchanged(amount: number) {
    credit.current = amount;
    setOpen(false);
  }
  return (
    <Dialog.Root open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.dialog}
          aria-describedby={undefined}
          onCloseAutoFocus={() => {
            onDismiss();
            if (credit.current) {
              showAppToast({ type: "success", title: t("Вы обменяли подарок на {0}", { 0: moonAmount(credit.current) }) });
              credit.current = null;
            }
          }}
          onOpenAutoFocus={event => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus({ preventScroll: true });
          }}
        >
          {initial.view === "send" && <SendGift peer={initial.peer} target={initial.target} busy={busy} setBusy={setBusy} onSent={() => setOpen(false)} />}
          {initial.view === "collection" && <GiftCollection profile={initial.profile} busy={busy} setBusy={setBusy} />}
          {initial.view === "public" && <GiftDetails item={initial.item} profileArt busy={busy} setBusy={setBusy} />}
          {initial.view === "received" && <ReceivedGift onExchanged={onExchanged} giftId={initial.giftId} busy={busy} setBusy={setBusy} />}
          {initial.view === "receipt" && <GiftReceiptDetails onExchanged={onExchanged} initial={initial} busy={busy} setBusy={setBusy} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

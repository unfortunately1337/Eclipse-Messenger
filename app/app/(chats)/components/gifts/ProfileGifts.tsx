"use client";

import { ChevronRight, Gift as GiftIcon } from "lucide-react";
import { useTranslation } from "@/components/LocaleProvider";
import { giftByKind, profileGiftArt, type GiftPeer } from "@/lib/gifts";
import { GiftArt } from "./GiftArt";
import { useGifts } from "./GiftProvider";
import { GiftGallery } from "./GiftCollection";
import { ProfileMediaTab, ScrollableTabsBar } from "../../client/profile-primitives";
import { useGiftPage } from "./useGiftPage";
import styles from "./ProfileGifts.module.css";

export function ProfileGifts({ profile, standalone = false }: { profile: GiftPeer; standalone?: boolean }) {
  const { viewerId, openGifts } = useGifts();
  const t = useTranslation();
  if (profile.id !== viewerId) {
    if (standalone) return <PublicGifts profile={profile} />;
    return (
      <div className="px-4 pb-6">
        <GiftGallery profile={profile} inProfile select={item => openGifts({ view: "public", item })} />
      </div>
    );
  }
  return (
    <div className="px-4 py-2">
      <ScrollableTabsBar className="justify-center">
        <ProfileMediaTab selected onClick={() => {}}>{t("Подарки")}</ProfileMediaTab>
      </ScrollableTabsBar>
      <GiftGallery profile={profile} inProfile select={item => openGifts({ view: "received", giftId: item.id })} />
    </div>
  );
}

function PublicGifts({ profile }: { profile: GiftPeer }) {
  const t = useTranslation();
  const { openGifts, viewerId } = useGifts();
  const { items, failed } = useGiftPage(profile.id, { limit: 3, mine: false, viewerId });
  const showCollection = items.length > 0 || failed;
  return (
    <div className={styles.shelf}>
      <button type="button" className={styles.send} onClick={() => openGifts({ view: "send", peer: profile })}>
        <GiftIcon size={18} />
        {t("Отправить подарок")}
      </button>
      {showCollection && (
        <button type="button" className={styles.collection} onClick={() => openGifts({ view: "collection", profile })}>
          <span>{t("Подарки")}</span>
          <span className={styles.preview}>
            {items.map(item => {
              const gift = giftByKind(item.kind);
              return gift && <span key={item.id}><GiftArt inFeed gift={profileGiftArt(gift)} /></span>;
            })}
          </span>
          <ChevronRight className={styles.arrow} size={16} />
        </button>
      )}
    </div>
  );
}

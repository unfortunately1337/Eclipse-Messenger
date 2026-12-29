"use client";

import SessionQrScanner from "@/app/app/(chats)/components/common/SessionQrScanner";

export default function ProfileQrScanner({ onBack }: { onBack: () => void }) {
  return <SessionQrScanner allowProfileCodes onCancel={onBack} onSuccess={onBack} />;
}

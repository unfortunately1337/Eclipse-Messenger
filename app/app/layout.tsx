import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getCurrentUserWithDevice } from "@/lib/server/auth";
import { speechProviders } from "@/lib/server/transcription";
import { TranscriptProvider } from "./(chats)/components/common/Transcript";
import { redis } from "@/lib/server/redis";
import E2EBootstrap from "@/app/app/E2EBootstrap";
import GlobalPresence from "@/app/app/GlobalPresence";
import GlobalMusicPlayer from "@/app/app/GlobalMusicPlayer";
import GlobalVoicePlayer from "@/app/app/GlobalVoicePlayer";
import GlobalLiveBackground from "@/app/app/GlobalLiveBackground";
import AppSecurityWatcher from "@/app/app/AppSecurityWatcher";
import EmailMigrationGate from "@/app/app/EmailMigrationGate";
import AppNotificationsBootstrap from "@/app/app/AppNotificationsBootstrap";
import PackLibraryProvider from "@/components/PackLibraryProvider";
import { GiftProvider } from "./(chats)/components/gifts/GiftProvider";
import { canClaimWelcomeGift } from "@/lib/server/welcome-gift";
import { WelcomeGiftModal } from "./WelcomeGiftModal";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const identity = await getCurrentUserWithDevice();

  if (!identity) {
    redirect("/login");
  }
  const { user, deviceId } = identity;

  const verifyKey = `email:verify:required:${user.id}`;
  if (!user.verified || !user.email) {
    await redis.set(verifyKey, "1", "EX", 60 * 60 * 24 * 30);
    redirect("/sign-up");
  }

  const [showWelcomeGift] = await Promise.all([
    canClaimWelcomeGift(user.id).catch(() => false),
    redis.del(verifyKey),
  ]);

  return (
    <PackLibraryProvider key={user.id} userId={user.id}>
      <GlobalLiveBackground />
      <div className="relative z-10">
      <E2EBootstrap />
      <GlobalPresence />
      <GlobalMusicPlayer />
      <GlobalVoicePlayer />
      <AppSecurityWatcher userId={user.id} deviceId={deviceId} />
      <Suspense fallback={null}><AppNotificationsBootstrap userId={user.id} /></Suspense>
      <EmailMigrationGate email={user.email} verified={user.verified} />
      <GiftProvider viewerId={user.id}>
        {showWelcomeGift && <WelcomeGiftModal userId={user.id} />}
        <TranscriptProvider providers={speechProviders()}><div>{children}</div></TranscriptProvider>
      </GiftProvider>
      </div>
    </PackLibraryProvider>
  );
}

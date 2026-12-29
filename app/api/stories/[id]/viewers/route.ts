import { NextRequest } from "next/server";
import { requireUserFromRequest } from "@/lib/server/auth";
import { ensureCsrfCookie } from "@/lib/server/csrf";
import { applyCors, handleOptions, jsonError, jsonOk, HttpError } from "@/lib/server/http";
import { prisma } from "@/lib/server/prisma";
import { refreshPresenceSnapshot } from "@/lib/server/presence";

const viewerFields = { id: true, link: true, displayName: true, avatarUrl: true } as const;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user } = await requireUserFromRequest(req);
    const { id } = await params;
    const parsedLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") ?? "", 10);
    const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(parsedLimit, 100)) : null;

    const story = await prisma.story.findFirst({
      where: {
        id,
        authorId: user.id,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!story) {
      throw new HttpError(404, "История не найдена");
    }

    const [viewsCount, viewers] = await Promise.all([
      prisma.storyView.count({
        where: { storyId: story.id },
      }),
      prisma.storyView.findMany({
        where: { storyId: story.id },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit ?? undefined,
        select: {
          id: true,
          createdAt: true,
          viewer: { select: viewerFields },
        },
      }),
    ]);

    const likes = await prisma.storyLike.findMany({
      where: { storyId: story.id, ...(limit === null ? {} : { userId: { in: viewers.map(view => view.viewer.id) } }) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { userId: true, user: { select: viewerFields } },
    });
    const likedUserIds = new Set(likes.map(like => like.userId));
    const recentViews = viewers.map(view => ({
      ...view.viewer,
      viewedAt: view.createdAt.toISOString(),
      liked: likedUserIds.has(view.viewer.id),
    }));
    const viewedUserIds = new Set(recentViews.map(viewer => viewer.id));
    const orderedViewers = limit === null ? [
      ...recentViews.filter(viewer => viewer.liked),
      ...likes.filter(like => !viewedUserIds.has(like.userId)).map(like => ({ ...like.user, viewedAt: null, liked: true })),
      ...recentViews.filter(viewer => !viewer.liked),
    ] : recentViews;
    const startedAt = Date.now();
    const presence = limit === null
      ? await refreshPresenceSnapshot(user.id, orderedViewers.map(viewer => viewer.id)).catch(() => null)
      : null;

    const res = jsonOk({
      storyId: story.id,
      viewsCount,
      recentViewers: recentViews.slice(0, 3),
      viewers: orderedViewers.map(viewer => ({
        ...viewer,
        onlineUntil: presence?.onlineExpiresInMsByUserId[viewer.id]
          ? startedAt + presence.onlineExpiresInMsByUserId[viewer.id] : undefined,
      })),
    });
    res.headers.set("Cache-Control", "private, no-store");
    ensureCsrfCookie(req, res);
    return applyCors(req, res);
  } catch (error) {
    return applyCors(req, jsonError(error));
  }
}

export function OPTIONS(req: NextRequest) {
  return handleOptions(req);
}

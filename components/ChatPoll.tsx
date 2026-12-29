"use client";

import { plural } from "@/lib/i18n/translate";
import { useTranslation } from "@/components/LocaleProvider";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { PollChoice } from "@/components/PollChoice";
import { renderEmojiText } from "@/components/EmojiText";
import { showAppToast } from "@/lib/client/app-toast";
import { packVote, unpackVote, type PollAttachment } from "@/lib/poll";
import { cn } from "@/lib/utils";

interface ChatPollProps {
  messageId: string;
  question: string;
  options: string[];
  quizMode: boolean;
  correctOptionIndex: number | null;
  correctIndices?: number[];
  multiple?: boolean;
  allowChange?: boolean;
  items?: PollAttachment[];
  expiresAt: string | null;

  myVoteIndex: number | null;
  totalVotes: number;
  optionCounts: Record<number, number>;
  isClosed: boolean;
  onVote: (optionIndex: number | null) => Promise<void> | void;
  onFetchResults: () => void;
  onOpenAttachment?: (attachment: PollAttachment) => void;

  bubbleClassName?: string;
  bubbleStyle?: React.CSSProperties;
  stackedBubbleShapeClass?: string;
  bubbleTailClass?: string;
  tailSlot?: React.ReactNode;
  isRemoving?: boolean;
  replyPreviewBlock?: React.ReactNode;
  reactions?: readonly unknown[];
  renderInlineReactions?: (align: "start" | "end") => React.ReactNode;
  renderBubbleMeta?: (props: { isReadDone?: boolean }) => React.ReactNode;
  isMine?: boolean;
}

export default function ChatPoll({
  messageId,
  question,
  options,
  quizMode,
  correctOptionIndex,
  correctIndices,
  multiple = false,
  allowChange,
  items,
  myVoteIndex,
  totalVotes,
  optionCounts,
  isClosed: closedByParent,
  expiresAt,
  onVote,
  onFetchResults,
  onOpenAttachment,
  bubbleClassName = "",
  bubbleStyle,
  stackedBubbleShapeClass = "",
  bubbleTailClass = "",
  tailSlot,
  isRemoving = false,
  replyPreviewBlock,
  reactions = [],
  renderInlineReactions = () => null,
  renderBubbleMeta = () => null,
  isMine = false,
}: ChatPollProps) {
  const t = useTranslation();
  const [votingIdx, setVotingIdx] = useState<number | null>(null);
  const [draftIndices, setDraftIndices] = useState<number[] | null>(null);
  const [expiredAt, setExpiredAt] = useState<string | null>(null);
  const isClosed = closedByParent || (!!expiresAt && expiredAt === expiresAt);
  useEffect(() => {
    if (!expiresAt || closedByParent) return;
    const deadline = Date.parse(expiresAt);
    if (!Number.isFinite(deadline)) return;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const remaining = deadline - Date.now();
      if (remaining <= 0) setExpiredAt(expiresAt);
      else timer = setTimeout(schedule, Math.min(remaining, 2147483647));
    }
    schedule();
    return () => clearTimeout(timer);
  }, [expiresAt, closedByParent]);
  const voteInFlight = useRef(false);

  const effectiveAllowChange = allowChange ?? !quizMode;
  const effectiveCorrect = useMemo(() => {
    const list = correctIndices?.length ? correctIndices : correctOptionIndex !== null ? [correctOptionIndex] : [];
    return new Set(list);
  }, [correctIndices, correctOptionIndex]);

  const attachmentsByIndex = useMemo(() => {
    const map = new Map<number, PollAttachment>();
    for (const item of items ?? []) map.set(item.index, item);
    return map;
  }, [items]);

  const fetchResultsRef = useRef(onFetchResults);
  useEffect(() => { fetchResultsRef.current = onFetchResults; }, [onFetchResults]);
  useEffect(() => { fetchResultsRef.current(); }, [messageId]);

  const selectedIndices = useMemo(() => unpackVote(myVoteIndex), [myVoteIndex]);
  const selectedSet = useMemo(() => new Set(selectedIndices), [selectedIndices]);
  const hasVoted = selectedIndices.length > 0;
  const showResults = isClosed || (hasVoted && draftIndices === null);
  const canEdit = !isClosed && (effectiveAllowChange || !hasVoted);
  const isDraftingMultiple = multiple && canEdit && (!hasVoted || draftIndices !== null);
  const pendingChoices = draftIndices ?? selectedIndices;

  async function submitVote(nextValue: number | null, indicatorIdx: number) {
    if (voteInFlight.current) return;
    voteInFlight.current = true;
    setVotingIdx(indicatorIdx);
    try {
      await onVote(nextValue);
      setDraftIndices(null);
    } catch (err) {
      console.error("Failed to vote:", err);
      showAppToast({ type: "error", title: t("Не удалось сохранить голос") });
    } finally {
      voteInFlight.current = false;
      setVotingIdx(null);
    }
  }

  function handleOptionClick(optionIdx: number) {
    if (!canEdit || voteInFlight.current) return;
    if (multiple) {
      setDraftIndices(pendingChoices.includes(optionIdx)
        ? pendingChoices.filter(i => i !== optionIdx)
        : [...pendingChoices, optionIdx].sort((a, b) => a - b));
      return;
    }
    if (myVoteIndex === optionIdx) {
      if (effectiveAllowChange) void submitVote(null, optionIdx);
      return;
    }
    void submitVote(optionIdx, optionIdx);
  }

  const getPercentage = (idx: number) => {
    if (totalVotes === 0) return 0;
    const count = optionCounts[idx] ?? 0;
    return Math.max(0, Math.min(100, Math.round((count / totalVotes) * 100)));
  };

  const subtitle = quizMode && multiple
    ? t("Викторина · несколько ответов")
    : quizMode
      ? t("Викторина")
      : multiple
        ? t("Несколько ответов")
        : t("Анонимный опрос");

  return (
    <div
      data-chat-poll
      className={`relative flex max-w-full flex-col gap-1.5 transition-opacity duration-75 ${
        isRemoving ? `message-dissolve-target ${isMine ? "message-dissolve-target-mine" : "message-dissolve-target-incoming"}` : ""
      }`}
    >
      <div
        data-poll-bubble
        style={bubbleStyle}
        className={cn(
          "relative z-10 flex min-h-[44px] max-w-full w-[min(84vw,370px)] md:w-[350px] lg:w-[370px] flex-col gap-2.5 rounded-[22px] p-4 text-zinc-100 shadow-sm",
          bubbleClassName,
          stackedBubbleShapeClass,
          bubbleTailClass,
        )}
      >
        {tailSlot}
        {replyPreviewBlock}

        <div className="flex flex-col gap-0.5">
          <h3 className="text-[15px] sm:text-[15.5px] font-semibold leading-[1.3] tracking-tight text-current select-text break-words">
            {renderEmojiText(question, { messageId, size: 20 })}
          </h3>
          <p className="text-[12px] text-current/60 font-normal leading-tight mt-0.5 select-none">
            {subtitle}
          </p>
        </div>

        <div className="-mx-1.5 flex flex-col gap-1">
          {options.map((option, idx) => {
            const isSelected = isDraftingMultiple ? pendingChoices.includes(idx) : selectedSet.has(idx);
            const isCorrect = quizMode && showResults && effectiveCorrect.has(idx);
            const isWrong = quizMode && showResults && selectedSet.has(idx) && effectiveCorrect.size > 0 && !effectiveCorrect.has(idx);
            return (
              <PollChoice
                key={idx}
                messageId={messageId}
                option={option}
                index={idx}
                percentage={getPercentage(idx)}
                selected={isSelected}
                correct={isCorrect}
                wrong={isWrong}
                showResults={showResults}
                disabled={!canEdit || votingIdx !== null}
                pending={votingIdx === idx}
                isMine={isMine}
                attachment={attachmentsByIndex.get(idx)}
                onVote={() => handleOptionClick(idx)}
                onOpenAttachment={onOpenAttachment}
              />
            );
          })}
        </div>

        {isDraftingMultiple && (
          <button
            type="button"
            disabled={(!hasVoted && !pendingChoices.length) || votingIdx !== null || packVote(pendingChoices) === myVoteIndex}
            onClick={() => void submitVote(packVote(pendingChoices), pendingChoices[0] ?? 0)}
            className="mt-0.5 flex h-9 w-full cursor-pointer items-center justify-center rounded-full bg-current/[0.12] text-[13px] font-semibold transition-all hover:bg-current/[0.18] active:scale-[0.98] disabled:cursor-default disabled:opacity-40"
          >
            {!hasVoted ? t("Проголосовать") : pendingChoices.length ? t("Изменить ответ") : t("Снять голос")}
          </button>
        )}

        {isDraftingMultiple && hasVoted && (
          <button type="button" className="py-2 text-sm" disabled={votingIdx !== null} onClick={() => setDraftIndices(null)}>
            {t("Отмена")}
          </button>
        )}
        <div className="mt-1 flex flex-col gap-2 select-none pb-0.5">
          <div data-poll-footer className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1 text-[11px] font-medium leading-4 tabular-nums">
            <div className="min-w-0">{reactions.length > 0 ? renderInlineReactions("start") : null}</div>
            <span data-poll-vote-count className="text-center opacity-65">{plural(totalVotes, ["голос", "голоса", "голосов"], "vote")}</span>
            <div className="flex items-center justify-end gap-1">{renderBubbleMeta({})}</div>
          </div>
          <span className="sr-only" role="status">{hasVoted ? t("Голос засчитан") : ""}</span>
        </div>
      </div>
    </div>
  );
}

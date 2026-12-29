"use client";
import { useEffect, useState, type RefObject } from "react";
import { Dialog } from "radix-ui";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "@/components/LocaleProvider";
import { getPanelVisualStyle } from "@/lib/client/panel-visual";
import AccountPackPicker from "./AccountPackPicker";
export default function EmojiStatusPicker({ open, onOpenChange, value, onSelect, glass, saving, error, triggerRef }: {
 open:boolean;onOpenChange:(value:boolean)=>void;value:string|null;onSelect:(id:string|null)=>void;glass:boolean;saving:boolean;error:string|null;triggerRef:RefObject<HTMLButtonElement|null>;
}) {
 const t=useTranslation(),reduced=useReducedMotion();
 const [mobile,setMobile]=useState(()=>typeof window!=="undefined"&&window.matchMedia("(max-width: 639px)").matches);
 useEffect(()=>{const media=window.matchMedia("(max-width: 639px)");const update=()=>setMobile(media.matches);update();media.addEventListener("change",update);return()=>media.removeEventListener("change",update);},[]);
 return <Dialog.Root open={open} onOpenChange={onOpenChange}><AnimatePresence>{open&&<Dialog.Portal forceMount>
 <Dialog.Overlay asChild forceMount><motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:reduced?0:.20}} className="fixed inset-0 z-[140] bg-black/40"/></Dialog.Overlay>
 <Dialog.Content asChild forceMount aria-describedby={undefined} onCloseAutoFocus={event=>{event.preventDefault();triggerRef.current?.focus();}}>
 <motion.div data-emoji-status-picker initial={{opacity:mobile?1:0,scale:mobile?1:.94,y:mobile?"100%":12}} animate={{opacity:1,scale:1,y:0}} exit={{opacity:mobile?1:0,scale:mobile?1:.96,y:mobile?"100%":8}} transition={{duration:reduced?0:.20,ease:[.22,1,.36,1]}} style={getPanelVisualStyle(glass)} className="fixed inset-x-0 bottom-0 z-[141] flex h-[min(620px,85dvh)] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#1c1c1e] p-4 pb-[max(16px,env(safe-area-inset-bottom))] text-zinc-100 shadow-2xl outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:h-[min(540px,80dvh)] sm:w-[min(420px,calc(100vw-24px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[28px]">
 <div className="mb-1 flex items-center gap-3"><Dialog.Title className="flex-1 text-[18px] font-semibold">{t("Эмодзи-статус")}</Dialog.Title></div>
 <div className="min-h-0 flex-1"><AccountPackPicker kind="emoji" mobile={mobile} selectedId={value} onEmoji={(_,id)=>{if(id&&!saving)onSelect(id);}}/></div>
 <div className="mt-3 flex items-center justify-between text-[12px]"><span className="text-red-400">{error}</span><button type="button" disabled={saving} onClick={()=>onSelect(null)} className="ml-auto rounded-full px-3 py-2 hover:bg-white/8 disabled:opacity-40">{t("Убрать статус")}</button></div>
 </motion.div></Dialog.Content></Dialog.Portal>}</AnimatePresence></Dialog.Root>;
}

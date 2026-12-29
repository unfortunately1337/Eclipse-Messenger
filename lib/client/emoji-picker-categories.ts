import { emojiKey } from "../telemoji";
import catalog from "./emoji-picker-metadata.json";

export const EMOJI_GROUPS = [
  ["faces", "Лица"],
  ["people", "Люди"],
  ["hands", "Руки и части тела"],
  ["animals", "Животные"],
  ["plants", "Растения"],
  ["weather", "Погода"],
  ["food", "Еда и напитки"],
  ["activities", "Спорт и игры"],
  ["celebrations", "Праздники"],
  ["travel", "Путешествия"],
  ["time", "Время"],
  ["objects", "Предметы"],
  ["symbols", "Символы"],
  ["other", "Другие эмодзи"],
  ["flags", "Флаги"],
] as const;

export type EmojiGroup = typeof EMOJI_GROUPS[number][0];
export type EmojiMood = "joy" | "sad" | "love" | "angry";
export type EmojiFilter = EmojiGroup | EmojiMood;

type Metadata = { group: EmojiGroup; order: number; names: string };
let emojiMetadata: Map<string, Metadata> | undefined;
function getEmojiMetadata() {
  return emojiMetadata ??= new Map((catalog as [string, EmojiGroup, string][]).map(([key, group, names], order) => [key, { group, order, names }]));
}
const fallback: Metadata = { group: "other", order: Infinity, names: "" };
const tones = /[\u{1F3FB}-\u{1F3FF}]/gu;
const flag = /^[\u{1F1E6}-\u{1F1FF}]{2}$/u;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const moods = {
  joy: new Set(Array.from("😀😃😄😁😆😅😂🤣🥲😊☺😇🙂😉😋😛😜🤪😝🤩🥳😺😸😹😻😽🤗🙌👏🎉🎊")),
  sad: new Set(Array.from("🥺🥹😢😭😞😔😟😕🙁☹😣😖😫😩😿🙍💔")),
  love: new Set(Array.from("😍🥰😘😗😙😚😻😽💋💌💕💞💓💗💖💘💝💟❣♥❤🧡💛💚💙🩵💜🤎🖤🩶🤍🩷🫶")),
  angry: new Set(Array.from("😠😡🤬😤👿😾💢")),
};

const keywords: Partial<Record<EmojiFilter, string>> = {
  faces: "лицо лица смайл смайлик эмоция",
  people: "люди человек",
  hands: "рука руки жест ладонь пальцы тело части тела нога ухо",
  animals: "животное животные",
  plants: "растение растения цветы листья природа",
  weather: "погода небо",
  food: "еда напиток",
  activities: "спорт игры",
  celebrations: "праздник праздники день рождения",
  travel: "транспорт путешествие",
  time: "время часы таймер",
  objects: "предмет вещь",
  symbols: "символ знак",
  flags: "флаг флаги страна",
  joy: "радость веселье улыбка смех смеюсь happy joy laugh",
  sad: "грусть плач слезы грустный слёзы печаль sad cry",
  love: "любовь сердце сердечко поцелуй love heart",
  angry: "злость гнев злюсь злой angry mad",
};

const russianNames: Record<string, string> = {
  "🤔": "думаю задумался задумчивый мысль",
  "🐱": "кот кошка котик",
  "🐈": "кот кошка котик",
  "🐶": "собака щенок",
  "🐕": "собака пес пёс",
  "🐻": "медведь мишка",
  "🦊": "лиса лис",
  "🐵": "обезьяна",
  "🎲": "кубик кости",
  "⚽": "футбол мяч",
  "🏀": "баскетбол мяч",
  "🎳": "боулинг",
  "🎯": "дартс мишень",
  "🎰": "слот казино",
  "🌧": "дождь",
  "☁": "облако облака туча",
  "☀": "солнце солнечно",
  "❄": "снег снежинка",
  "🌈": "радуга",
  "☔": "зонт зонтик дождь",
  "⛈": "гроза молния",
};

export function emojiPickerGroup(emoji: string) {
  return findMetadata(emojiKey(emoji)).group;
}

function findMetadata(key: string) {
  const emojiMetadata = getEmojiMetadata();
  return emojiMetadata.get(key) ?? emojiMetadata.get(key.replace(tones, "")) ?? fallback;
}

// Only the built-in collection uses a curated category order. Imported packs never use this sort.
const groupOrder = new Map<EmojiGroup, number>(EMOJI_GROUPS.map(([id], index) => [id, index]));

export function sortPickerEmoji<Item extends { emoji: string }>(items: readonly Item[]) {
  return items.map(item => {
    const { group, order } = findMetadata(emojiKey(item.emoji));
    return { item, group: groupOrder.get(group)!, order };
  }).sort((a, b) => a.group - b.group || a.order - b.order)
    .map(({ item }) => item);
}

export function normalizeEmojiSearch(value: string) {
  return emojiKey(value).toLowerCase().replaceAll("ё", "е").trim();
}

export function createEmojiMatcher(filter: EmojiFilter | null, query: string, locale: string) {
  const terms = normalizeEmojiSearch(query).split(/\s+/).filter(Boolean);
  const countries = terms.length ? new Intl.DisplayNames([locale, "en"], { type: "region", fallback: "none" }) : null;
  return (value: string, packTitle = "") => {
    if (!filter && !terms.length) return true;
    const emoji = emojiKey(value);
    const pack = normalizeEmojiSearch(packTitle);
    const keys = getEmojiMetadata().has(emoji) ? [emoji] : Array.from(segmenter.segment(emoji), part => part.segment);
    const words = keys.flatMap(key => {
      const { group, names } = findMetadata(key);
      const matchingMoods = (Object.keys(moods) as EmojiMood[]).filter(mood => moods[mood].has(key));
      if (filter && group !== filter && !matchingMoods.includes(filter as EmojiMood)) return [];
      const code = flag.test(key) ? Array.from(key, char => String.fromCharCode(char.codePointAt(0)! - 0x1F1E6 + 65)).join("") : "";
      const country = code ? countries?.of(code) : "";
      return [key, names, keywords[group], country, code, russianNames[key], ...matchingMoods.map(mood => keywords[mood])];
    });
    if (filter && !words.length) return false;
    const text = normalizeEmojiSearch([pack, ...words].join(" "));
    return terms.every(term => text.includes(term));
  };
}

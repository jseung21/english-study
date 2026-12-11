"use client";

// 영한 사전 (Wiktionary 기반, CC BY-SA 4.0) — public/dict/en-ko.json 을 처음 쓸 때 한 번만 내려받는다

export type DictSense = { pos: string; ko: string };
export type DictResult = { lemma: string; senses: DictSense[] };

let dictPromise: Promise<Record<string, string>> | null = null;

export function loadDict(): Promise<Record<string, string>> {
  if (!dictPromise) {
    dictPromise = fetch("/dict/en-ko.json")
      .then((r) => {
        if (!r.ok) throw new Error("사전을 불러오지 못했어요");
        return r.json();
      })
      .catch((e) => {
        dictPromise = null; // 다음에 다시 시도
        throw e;
      });
  }
  return dictPromise;
}

const POS_LABEL: Record<string, string> = {
  동: "동사", 명: "명사", 형: "형용사", 부: "부사", 전: "전치사", 접: "접속사", 대: "대명사", 감: "감탄사",
  한: "한정사", 관: "관사", 수: "수사", 접미: "접미사", 접두: "접두사", 구: "구", 고: "고유명사", 축: "축약",
};

// 자주 나오는 불규칙 변화 (동사 과거/과거분사, 복수, 비교급)
const IRREGULAR: Record<string, string> = {
  was: "be", were: "be", been: "be", am: "be", is: "be", are: "be", being: "be",
  had: "have", has: "have", did: "do", does: "do", done: "do", went: "go", gone: "go", goes: "go",
  arose: "arise", arisen: "arise", awoke: "awake", awoken: "awake", bore: "bear", born: "bear", borne: "bear",
  beat: "beat", beaten: "beat", became: "become", began: "begin", begun: "begin", bent: "bend", bet: "bet",
  bound: "bind", bit: "bite", bitten: "bite", bled: "bleed", blew: "blow", blown: "blow", broke: "break", broken: "break",
  bred: "breed", brought: "bring", built: "build", burnt: "burn", burst: "burst", bought: "buy", caught: "catch",
  chose: "choose", chosen: "choose", clung: "cling", came: "come", cost: "cost", crept: "creep", cut: "cut",
  dealt: "deal", dug: "dig", drew: "draw", drawn: "draw", dreamt: "dream", drank: "drink", drunk: "drink",
  drove: "drive", driven: "drive", dwelt: "dwell", ate: "eat", eaten: "eat", fell: "fall", fallen: "fall",
  fed: "feed", felt: "feel", fought: "fight", found: "find", fled: "flee", flung: "fling", flew: "fly", flown: "fly",
  forbade: "forbid", forbidden: "forbid", forgot: "forget", forgotten: "forget", forgave: "forgive", forgiven: "forgive",
  froze: "freeze", frozen: "freeze", got: "get", gotten: "get", gave: "give", given: "give", ground: "grind",
  grew: "grow", grown: "grow", hung: "hang", heard: "hear", hid: "hide", hidden: "hide", hit: "hit", held: "hold",
  hurt: "hurt", kept: "keep", knelt: "kneel", knew: "know", known: "know", laid: "lay", led: "lead", leapt: "leap",
  learnt: "learn", left: "leave", lent: "lend", let: "let", lay: "lie", lain: "lie", lit: "light", lost: "lose",
  made: "make", meant: "mean", met: "meet", paid: "pay", put: "put", quit: "quit", read: "read", rode: "ride",
  ridden: "ride", rang: "ring", rung: "ring", rose: "rise", risen: "rise", ran: "run", said: "say", saw: "see",
  seen: "see", sought: "seek", sold: "sell", sent: "send", set: "set", shook: "shake", shaken: "shake", shone: "shine",
  shot: "shoot", showed: "show", shown: "show", shrank: "shrink", shrunk: "shrink", shut: "shut", sang: "sing",
  sung: "sing", sank: "sink", sunk: "sink", sat: "sit", slept: "sleep", slid: "slide", slung: "sling", smelt: "smell",
  spoke: "speak", spoken: "speak", sped: "speed", spent: "spend", spilt: "spill", spun: "spin", spat: "spit",
  split: "split", spread: "spread", sprang: "spring", sprung: "spring", stood: "stand", stole: "steal", stolen: "steal",
  stuck: "stick", stung: "sting", stank: "stink", strode: "stride", struck: "strike", strove: "strive", swore: "swear",
  sworn: "swear", swept: "sweep", swam: "swim", swum: "swim", swung: "swing", took: "take", taken: "take",
  taught: "teach", tore: "tear", torn: "tear", told: "tell", thought: "think", threw: "throw", thrown: "throw",
  understood: "understand", woke: "wake", woken: "wake", wore: "wear", worn: "wear", wove: "weave", woven: "weave",
  wept: "weep", won: "win", wound: "wind", wrung: "wring", wrote: "write", written: "write",
  men: "man", women: "woman", children: "child", feet: "foot", teeth: "tooth", geese: "goose", mice: "mouse",
  oxen: "ox", people: "person", lives: "life", wives: "wife", knives: "knife", leaves: "leaf", wolves: "wolf",
  halves: "half", selves: "self", shelves: "shelf", loaves: "loaf", thieves: "thief",
  better: "good", best: "good", worse: "bad", worst: "bad", less: "little", least: "little", more: "many", most: "many",
  further: "far", farther: "far", furthest: "far", farthest: "far",
  "n't": "not", "'ll": "will", "'ve": "have", "'re": "be", "'d": "would", "'m": "be",
};

const isVowel = (c: string) => "aeiou".includes(c);

/** 원형 후보들 (앞쪽이 더 그럴듯함) */
function candidates(raw: string): string[] {
  const w = raw.toLowerCase().replace(/[’]/g, "'").replace(/'s$/, "").replace(/^'+|'+$/g, "");
  const out: string[] = [w];
  const add = (x: string) => x.length >= 2 && !out.includes(x) && out.push(x);
  if (IRREGULAR[w]) add(IRREGULAR[w]);
  const undouble = (stem: string) => {
    const n = stem.length;
    if (n >= 3 && stem[n - 1] === stem[n - 2] && !isVowel(stem[n - 1]) && !"lsz".includes(stem[n - 1])) add(stem.slice(0, -1));
  };
  // -ing
  if (w.endsWith("ing") && w.length > 4) {
    const s = w.slice(0, -3);
    add(s);
    add(s + "e");
    undouble(s);
    if (s.endsWith("y")) add(s.slice(0, -1) + "ie"); // lying -> lie
  }
  // -ed
  if (w.endsWith("ied") && w.length > 4) add(w.slice(0, -3) + "y");
  if (w.endsWith("ed") && w.length > 3) {
    const s = w.slice(0, -2);
    add(s);
    add(s + "e");
    undouble(s);
    add(w.slice(0, -1));
  }
  // -s / -es / -ies
  if (w.endsWith("ies") && w.length > 4) add(w.slice(0, -3) + "y");
  if (w.endsWith("ves") && w.length > 4) {
    add(w.slice(0, -3) + "f");
    add(w.slice(0, -3) + "fe");
  }
  if (w.endsWith("es") && w.length > 3) add(w.slice(0, -2));
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) add(w.slice(0, -1));
  // 비교급·최상급
  if (w.endsWith("iest")) add(w.slice(0, -4) + "y");
  if (w.endsWith("ier")) add(w.slice(0, -3) + "y");
  if (w.endsWith("est") && w.length > 4) {
    const s = w.slice(0, -3);
    add(s);
    add(s + "e");
    undouble(s);
  }
  if (w.endsWith("er") && w.length > 3) {
    const s = w.slice(0, -2);
    add(s);
    add(s + "e");
    undouble(s);
  }
  // 부사 -ly
  if (w.endsWith("ily") && w.length > 4) add(w.slice(0, -3) + "y");
  if (w.endsWith("ly") && w.length > 4) {
    add(w.slice(0, -2));
    if (w.endsWith("ally")) add(w.slice(0, -4));
    if (w.endsWith("bly")) add(w.slice(0, -1) + "e");
  }
  return out;
}

function parse(v: string): DictSense[] {
  return v.split(";").map((s) => {
    const i = s.indexOf("|");
    const pos = s.slice(0, i);
    return { pos: POS_LABEL[pos] ?? pos, ko: s.slice(i + 1) };
  });
}

/** 단어(변화형 포함)를 사전에서 찾는다. 원형을 먼저 보여주되 변화형 자체 항목이 있으면 함께 쓴다 */
export function lookupIn(dict: Record<string, string>, word: string): DictResult | null {
  for (const c of candidates(word)) {
    const v = dict[c];
    if (v) return { lemma: c, senses: parse(v) };
  }
  return null;
}

export async function lookupWord(word: string): Promise<DictResult | null> {
  return lookupIn(await loadDict(), word);
}

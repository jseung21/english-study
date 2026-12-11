"""@langle/en-ko(Wiktionary 기반, CC BY-SA 4.0) 데이터를 앱용 소형 영한 사전으로 변환.

사용법: npm pack @langle/en-ko && tar xzf langle-en-ko-*.tgz
        python3 scripts/build_dict.py package public/dict/en-ko.json
"""
import json, re, sys

POS = {"verb": "동", "noun": "명", "adjective": "형", "adverb": "부", "preposition": "전", "conjunction": "접",
       "pronoun": "대", "interjection": "감", "determiner": "한", "article": "관", "numeral": "수", "num": "수",
       "particle": "", "suffix": "접미", "prefix": "접두", "phrase": "구", "proper noun": "고", "contraction": "축", "unknown": ""}

src, out = sys.argv[1], sys.argv[2]
data = {}
for f in ("dict-1.json", "dict-2.json"):
    data.update(json.load(open(f"{src}/{f}", encoding="utf-8")))

res = {}
for word, v in data.items():
    if " " in word or not re.fullmatch(r"[a-z][a-z'\-]*", word):
        continue
    senses, seen = [], set()
    for s in v[0]:
        pos, ko = s[0], s[1].strip()
        ko = re.sub(r"\s*〔.*?〕", "", ko).strip()  # 영어 풀이 괄호 제거
        if not ko or ko in seen:
            continue
        seen.add(ko)
        senses.append(f"{POS.get(pos, '')}|{ko[:60]}")
        if len(senses) == 3:
            break
    if senses:
        res[word] = ";".join(senses)

json.dump(res, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(res), "entries")

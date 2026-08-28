"""One-off: generate locale JSONs from en.json via Emergent LLM (Claude Haiku).
Run: cd /app/scripts && python gen_translations.py
"""
import asyncio, json, os, sys
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
sys.path.insert(0, "/app/backend")
from emergentintegrations.llm.chat import LlmChat, UserMessage

LOCALES_DIR = "/app/frontend/src/i18n/locales"
EN = json.load(open(f"{LOCALES_DIR}/en.json", encoding="utf-8"))

TARGETS = {
    "fr": "French",
    "de": "German",
    "es": "Spanish",
    "pt": "Portuguese (Brazil)",
    "it": "Italian",
    "hi": "Hindi",
    "ar": "Arabic (Modern Standard)",
    "ru": "Russian",
    "ja": "Japanese",
    "ko": "Korean",
    "zhHans": "Simplified Chinese (Mandarin)",
    "zhHant": "Traditional Chinese (as used in Hong Kong / Cantonese-speaking regions)",
}

SYSTEM = (
    "You are a professional mobile app localizer. Translate the JSON values from English "
    "to the target language. RULES: 1) Keep ALL keys identical and JSON structure identical. "
    "2) Keep {{placeholders}} EXACTLY as-is. 3) Preserve emoji, the '·' separator, brand name 'pin1', "
    "'UPI', '₹', 'cr', '100m', '500m', '2FA' and other technical tokens. 4) Values that are ALL-CAPS "
    "in English should be short, punchy button/label style in the target language (use normal casing "
    "for scripts without capitals). 5) Output ONLY the translated JSON, no markdown fences, no commentary."
)


def flat_keys(d, p=""):
    out = []
    for k, v in d.items():
        kk = f"{p}.{k}" if p else k
        out.extend(flat_keys(v, kk)) if isinstance(v, dict) else out.append(kk)
    return out


EN_KEYS = sorted(flat_keys(EN))


async def translate(code: str, lang: str) -> bool:
    chat = LlmChat(
        api_key=os.environ["EMERGENT_LLM_KEY"],
        session_id=f"i18n-{code}",
        system_message=SYSTEM,
    ).with_model("anthropic", "claude-haiku-4-5-20251001")
    prompt = f"Target language: {lang}\n\nJSON to translate:\n{json.dumps(EN, ensure_ascii=False, indent=1)}"
    resp = await chat.send_message(UserMessage(text=prompt))
    text = resp.strip()
    if text.startswith("```"):
        text = text.split("```")[1]
        if text.startswith("json"):
            text = text[4:]
    data = json.loads(text)
    if sorted(flat_keys(data)) != EN_KEYS:
        missing = set(EN_KEYS) - set(flat_keys(data))
        extra = set(flat_keys(data)) - set(EN_KEYS)
        print(f"  ✗ {code}: key mismatch missing={missing} extra={extra}")
        return False
    with open(f"{LOCALES_DIR}/{code}.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"  ✓ {code} ({lang}) written")
    return True


async def main():
    only = sys.argv[1:] or list(TARGETS)
    for code in only:
        ok = False
        for attempt in range(2):
            try:
                ok = await translate(code, TARGETS[code])
                if ok:
                    break
            except Exception as e:
                print(f"  ! {code} attempt {attempt+1} failed: {e}")
        if not ok:
            print(f"FAILED: {code}")


asyncio.run(main())

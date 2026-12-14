import base64, json, os, sys, urllib.request
OUT = os.path.dirname(os.path.abspath(__file__))
BASE = ("Abstract vertical background for a mobile app store screenshot. A smooth {palette} gradient with soft out-of-focus "
        "light and very faint, low-contrast silhouettes of tabletop game pieces (dice, meeples, cards, hexagon tiles) near the edges. "
        "The centre stays calm and simple. No text, no letters, no numbers, no logos, no people, no real game artwork.")
SETS = {
  "default": "deep emerald green into warm gold",
  "group-vote": "deep teal into bright sky blue",
  "year-in-review": "warm amber into rich burgundy",
  "score-tracker": "deep plum purple into coral pink",
}
for name, palette in SETS.items():
    body = {"contents": [{"parts": [{"text": BASE.format(palette=palette)}]}],
            "generationConfig": {"imageConfig": {"aspectRatio": "9:16"}}}
    req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent",
        data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": os.environ["GEMINI_API_KEY"]})
    with urllib.request.urlopen(req, timeout=180) as r:
        data = json.load(r)
    parts = data["candidates"][0]["content"]["parts"]
    img = next(p["inlineData"] for p in parts if "inlineData" in p)
    open(f"{OUT}/{name}.png", "wb").write(base64.b64decode(img["data"]))
    print(name, img["mimeType"])

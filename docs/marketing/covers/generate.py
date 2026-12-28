"""Paints the box art for the invented games in the store screenshots. Paid: one Gemini image per game.

Usage: GEMINI_API_KEY=... python3 docs/marketing/covers/generate.py [name ...]
"""
import base64, json, os, sys, urllib.request

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "art")
BASE = ("Original painted illustration for the front of a modern board game box, square, edge to edge. {scene} "
        "Richly detailed hand-painted digital illustration, vivid saturated colour, dramatic light, strong depth, one clear focal point "
        "that still reads at thumbnail size. Keep the {space} of the picture calm and uncluttered. "
        "An original design that does not copy any existing game, artist, brand or character. "
        "No text, no letters, no numbers, no signs with writing, no logos, no border, no white margin, no frame, no box edges, no signature, no watermark. The painting must fill the whole canvas to every edge.")
SCENES = {
    "clockwork-market": ("A bustling covered market inside a giant clock tower, brass automaton stallholders, huge glowing gears overhead, stalls of copper birds and coloured glass, teal shadows and warm amber lamplight.", "top quarter"),
    "lantern-grove": ("A twilight forest where hundreds of glowing paper lanterns hang from ancient trees, a small fox on a mossy path looking up, violet and indigo dusk with golden orange light.", "bottom quarter"),
    "harbour-council": ("A colourful old harbour town at sunrise seen from the water, tall sailing ship with crimson sails arriving, merchants gathered on the stone quay, turquoise sea, coral pink and gold sky.", "top quarter"),
    "tiny-orchard": ("A miniature walled orchard with bright red apples and pears, a hedgehog pushing a tiny wooden cart of fruit, bees and blossom, fresh spring greens and sunny sky blue.", "top quarter"),
    "night-courier": ("A cloaked courier leaping between steep rooftops of a lamplit city at night, satchel flying, huge pale moon, deep blue and magenta sky with warm lit windows.", "bottom quarter"),
    "salt-and-sail": ("A small racing sailboat with a striped yellow and white sail crashing through an enormous emerald wave, sea spray, gulls, a white lighthouse on a far cliff, bright stormy daylight.", "bottom quarter"),
    "ember-vale": ("A volcanic valley at dusk with rivers of glowing lava, a lone traveller with a staff on a stone bridge, a friendly giant salamander made of embers, scarlet, orange and deep purple.", "top quarter"),
    "quiet-archive": ("A vast circular library with spiralling shelves, a floating blue whale made of paper and light drifting between them, a small archivist holding a lamp, sapphire blue and warm gold.", "bottom quarter"),
}
for name in sys.argv[1:] or SCENES:
    scene, space = SCENES[name]
    body = {"contents": [{"parts": [{"text": BASE.format(scene=scene, space=space)}]}],
            "generationConfig": {"imageConfig": {"aspectRatio": "1:1"}}}
    request = urllib.request.Request(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent",
        data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": os.environ["GEMINI_API_KEY"]})
    with urllib.request.urlopen(request, timeout=180) as response:
        parts = json.load(response)["candidates"][0]["content"]["parts"]
    image = next(part["inlineData"] for part in parts if "inlineData" in part)
    with open(f"{OUT}/{name}.png", "wb") as file:
        file.write(base64.b64decode(image["data"]))
    print(name, image["mimeType"])

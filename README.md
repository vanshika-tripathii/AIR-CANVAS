# Air Canvas

Draw in the air with your finger, or write a maths problem in the air and have AI solve it. Hand tracking runs in your browser, so your video never leaves your device.

## Gestures

| Hand | Action |
|---|---|
| One finger | Draw |
| Two fingers | Point at a button and hold to press it |
| Open palm | Erase |
| Fist | Lift the pen |

You can also click the buttons: four colours, Shapes, Undo, Redo, Clear, Save (PNG), Solve and Stop camera.

Turn **Shapes** on to snap rough lines, circles, triangles and rectangles into clean ones. Undo brings back what you drew. Leave it off when writing maths, or a 0 could become a circle.

The camera turns itself off when the tab is hidden, or after 30 seconds without a hand.

## Run the web app

Needs Node.js 20.9 or later.

```bash
cd web
npm install
cp .env.example .env.local   # add your ANTHROPIC_API_KEY
npm run dev
```

Open http://localhost:3000. Drawing works without the key; only Solve needs it.

## How it works

1. MediaPipe finds 21 hand landmarks in each camera frame, on your device.
2. The landmarks are turned into a gesture by checking which fingers are raised (`web/src/lib/gestures.ts`). This uses 3D positions, because a finger pointing at the camera looks short in 2D. A gesture must hold for 3 frames, and losing the hand for under 0.4 seconds doesn't end a stroke.
3. A One Euro filter removes hand shake without adding much lag (`smoothing.ts`).
4. Strokes are stored as a list of actions, which is what makes undo and redo work (`drawing.ts`).
5. With Shapes on, a finished stroke is compared with a line, a circle and a polygon whose corners come from the Ramer-Douglas-Peucker algorithm. It also tries trimming the ends, because raising or curling a finger leaves a small hook. The closest fit wins, and a stroke that fits none is left alone (`shapes.ts`).
6. Solve crops the ink to a small black-and-white image and sends it to a server route, which asks Claude for the problem, steps and answer in a fixed format (`web/src/app/api/solve/route.ts`).

Built with Next.js, React, TypeScript, Tailwind CSS, MediaPipe, the Claude API and Zod.

## Deploy

On Netlify or Vercel, set the base (root) directory to `web` and add `ANTHROPIC_API_KEY`. The solver allows 10 requests per visitor every 10 minutes on each server instance. Set a spend limit on the key as well.

## Original Python version

The first version uses OpenCV and runs on the desktop. Lift the pen by bringing your thumb and index fingertip together, and press `q` to quit.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python main.py
```

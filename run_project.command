#!/bin/bash
# Yard Foresight - one-click launcher (macOS). Double-click this file in Finder.
#   1) installs Python deps   2) runs the 41 unit tests
#   3) runs the strategy on the test split (results -> results/latest_run.json)
#   4) installs web deps if needed and opens the website (with the chatbot) in your browser
cd "$(dirname "$0")" || exit 1
PY=$(command -v python3 || command -v python)
if [ -z "$PY" ]; then echo "Python 3 is not installed: https://www.python.org/downloads/"; read -r -p "Press Enter to close"; exit 1; fi
if ! command -v npm >/dev/null; then echo "Node.js is not installed: https://nodejs.org/"; read -r -p "Press Enter to close"; exit 1; fi

echo "== 1/4 Installing Python packages =="
"$PY" -m pip install -q -r requirements.txt

echo "== 2/4 Running unit tests =="
"$PY" -m pytest -q tests || echo "!! Some tests failed (see above) - continuing."

echo "== 3/4 Running the placement strategy on the test split (about 2 minutes) =="
"$PY" -m src.run --strategy solution.my_strategy.ExpectedBlockingStrategy --data-dir data/test -o results/latest_run.json

echo "== 4/4 Starting the website =="
cd web || exit 1
[ -d node_modules ] || npm install
[ -f .env.local ] || echo "(Chatbot disabled: put GROQ_API_KEY=... in web/.env.local to enable it.)"
(sleep 4; open "http://localhost:5173") &
echo "Website running at http://localhost:5173  -  close this window (or press Ctrl+C) to stop it."
npm run dev -- --port 5173 --strictPort

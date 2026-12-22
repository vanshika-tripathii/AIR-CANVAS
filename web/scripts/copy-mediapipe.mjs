// Serves MediaPipe's WebAssembly files from this site, matching the installed version.
import { cpSync } from "node:fs";

cpSync("node_modules/@mediapipe/tasks-vision/wasm", "public/mediapipe", { recursive: true });

"""Air Canvas: draw in the air with your index finger. Press q to quit."""
import time

import cv2

from canvas import Canvas
from hand_tracker import HandTracker
from toolbar import CLEAR, COLORS, Toolbar

FRAME_WIDTH = 960  # camera frames are resized to this width, keeping their shape
LINE_THICKNESS = 2


def open_camera():
    # macOS may prompt for camera permission on first open
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        raise SystemExit(
            "Could not open the webcam. On macOS, allow Camera for Terminal/Cursor "
            "in System Settings → Privacy & Security → Camera, then run again."
        )
    return cap


def prepare(frame):
    """Mirrors the frame and resizes it to FRAME_WIDTH."""
    height, width = frame.shape[:2]
    frame = cv2.resize(frame, (FRAME_WIDTH, round(height * FRAME_WIDTH / width)))
    return cv2.flip(frame, 1)


def main():
    cap = open_camera()
    tracker = HandTracker()
    toolbar = Toolbar(FRAME_WIDTH)
    canvas = None
    color = COLORS["BLUE"]

    try:
        while True:
            ret, frame = cap.read()
            if not ret or frame is None:
                print("Waiting for camera frame… grant Camera access if prompted.")
                time.sleep(0.5)  # lets the OS permission dialog complete
                continue

            frame = prepare(frame)
            if canvas is None:
                canvas = Canvas(FRAME_WIDTH, frame.shape[0])

            fingertip, pen_down = tracker.update(frame)

            if not pen_down:
                canvas.end_stroke()
            elif toolbar.contains(fingertip):
                canvas.end_stroke()  # so the next stroke doesn't join up with this one
                button = toolbar.button_at(fingertip)
                if button == CLEAR:
                    canvas.clear()
                elif button:
                    color = COLORS[button]
            else:
                canvas.draw_to(fingertip, color, LINE_THICKNESS)

            canvas.overlay_on(frame)
            paint = canvas.image.copy()
            toolbar.draw(frame)
            toolbar.draw(paint)
            cv2.imshow("Output", frame)
            cv2.imshow("Paint", paint)

            if cv2.waitKey(1) == ord("q"):
                break
    finally:
        cap.release()
        tracker.close()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    main()

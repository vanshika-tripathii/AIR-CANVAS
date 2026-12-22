"""The button bar at the top: Clear and the four colours."""
import cv2

CLEAR = "CLEAR"
COLORS = {  # BGR
    "BLUE": (255, 0, 0),
    "GREEN": (0, 255, 0),
    "RED": (0, 0, 255),
    "YELLOW": (0, 255, 255),
}

# (name, left edge, right edge, text start), laid out for a 640-pixel-wide frame
BASE_WIDTH = 640
BASE_HEIGHT = 65
BUTTONS = [
    (CLEAR, 40, 140, 49),
    ("BLUE", 160, 255, 185),
    ("GREEN", 275, 370, 298),
    ("RED", 390, 485, 420),
    ("YELLOW", 505, 600, 520),
]


class Toolbar:
    def __init__(self, frame_width):
        self._scale = frame_width / BASE_WIDTH
        self.height = self._px(BASE_HEIGHT)

    def _px(self, value):
        return round(value * self._scale)

    def contains(self, point):
        return point[1] <= self.height

    def button_at(self, point):
        """Returns the name of the button under point, or None."""
        if self.contains(point):
            for name, left, right, _ in BUTTONS:
                if self._px(left) <= point[0] <= self._px(right):
                    return name
        return None

    def draw(self, image):
        for name, left, right, text_x in BUTTONS:
            border = COLORS.get(name, (0, 0, 0))
            cv2.rectangle(image, (self._px(left), 1), (self._px(right), self.height), border, 2)
            cv2.putText(image, name, (self._px(text_x), self._px(33)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.5 * self._scale, (0, 0, 0), 2, cv2.LINE_AA)

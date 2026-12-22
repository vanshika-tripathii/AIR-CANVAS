"""Stores the drawing as an image, so each frame only adds the newest line."""
import cv2
import numpy as np


class Canvas:
    def __init__(self, width, height):
        self.image = np.full((height, width, 3), 255, dtype=np.uint8)
        self._ink = np.zeros((height, width), dtype=np.uint8)  # 255 where something is drawn
        self._last_point = None

    def draw_to(self, point, color, thickness):
        """Continues the current stroke to point, or starts a new stroke there."""
        if self._last_point is not None:
            cv2.line(self.image, self._last_point, point, color, thickness)
            cv2.line(self._ink, self._last_point, point, 255, thickness)
        self._last_point = point

    def end_stroke(self):
        self._last_point = None

    def clear(self):
        self.image[:] = 255
        self._ink[:] = 0
        self.end_stroke()

    def overlay_on(self, frame):
        """Copies the drawing onto the camera frame."""
        cv2.copyTo(self.image, self._ink, frame)

"""Finds the hand in a frame and works out if the pen is up or down."""
import math

import cv2
import mediapipe as mp

# MediaPipe landmark numbers
WRIST = 0
THUMB_TIP = 4
INDEX_KNUCKLE = 5
INDEX_TIP = 8
MIDDLE_KNUCKLE = 9
PINKY_KNUCKLE = 17

# Thumb-to-index distance, as a fraction of hand size.
# Two limits stop the pen flickering when the distance is near the edge.
PEN_UP_BELOW = 0.35
PEN_DOWN_ABOVE = 0.45


def pinch_ratio(points):
    """Thumb-to-index distance divided by hand size, so tilt and distance don't matter."""
    hand_size = max(
        math.dist(points[WRIST], points[MIDDLE_KNUCKLE]),
        math.dist(points[INDEX_KNUCKLE], points[PINKY_KNUCKLE]),
        1,
    )
    return math.dist(points[THUMB_TIP], points[INDEX_TIP]) / hand_size


class HandTracker:
    def __init__(self):
        self._mp_hands = mp.solutions.hands
        self._draw = mp.solutions.drawing_utils
        self._hands = self._mp_hands.Hands(max_num_hands=1, min_detection_confidence=0.7)
        self._pen_down = False

    def update(self, frame):
        """Returns (fingertip, pen_down). fingertip is None when no hand is visible."""
        result = self._hands.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        if not result.multi_hand_landmarks:
            self._pen_down = False
            return None, False

        hand = result.multi_hand_landmarks[0]
        height, width = frame.shape[:2]
        points = [(int(lm.x * width), int(lm.y * height)) for lm in hand.landmark]

        limit = PEN_UP_BELOW if self._pen_down else PEN_DOWN_ABOVE
        self._pen_down = pinch_ratio(points) > limit

        self._draw.draw_landmarks(frame, hand, self._mp_hands.HAND_CONNECTIONS)
        cv2.circle(frame, points[INDEX_TIP], 3, (0, 255, 0), -1)
        return points[INDEX_TIP], self._pen_down

    def close(self):
        self._hands.close()

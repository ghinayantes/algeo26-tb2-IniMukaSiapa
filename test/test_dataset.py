import io
import numpy as np
import pytest

from PIL import Image
from app import dataset

def img_bytes(seed = 0, fmt = "PNG"):
    arr = (np.random.default_rng(seed).random((20, 16))*255).astype("uint8")
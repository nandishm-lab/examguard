import base64
import cv2
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from proctor import AIProctorEngine

app = FastAPI(title="EXAMGUARD AI Proctoring Engine", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

engine = AIProctorEngine()


class FramePayload(BaseModel):
    image: str  # Base64 data URL from React canvas


@app.get("/health")
def health_check():
    return {
        "status": "OK",
        "service": "EXAMGUARD AI Engine",
        "engine": engine.engine_name,
    }


@app.post("/analyze")
def analyze_frame(payload: FramePayload):
    try:
        raw = payload.image
        if "," in raw:
            raw = raw.split(",", 1)[1]

        img_bytes = base64.b64decode(raw)
        np_arr = np.frombuffer(img_bytes, dtype=np.uint8)
        frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)

        if frame is None:
            raise HTTPException(status_code=400, detail="Invalid JPEG image data")

        return engine.analyze_frame(frame)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))